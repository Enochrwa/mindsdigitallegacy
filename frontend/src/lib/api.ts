/**
 * Typed client for the MDL API (backend/). Design rules (ADR-0004):
 *  - the session lives in an httpOnly cookie, so the client never sees or stores a token;
 *  - every call sends `credentials: "include"` and, for mutations, the custom CSRF header;
 *  - failures become a small closed set of results, never raw server text, so UI code cannot
 *    accidentally render something the server should not have sent.
 */

import { API_BASE_URL, describeSetup, setupWarnings } from "./env";

export const BASE_URL: string = API_BASE_URL;

// Tell whoever opens the browser console which mode this is, and warn about setups that fail in real browsers.
if (typeof window !== "undefined") {
  if (import.meta.env.DEV) console.info(`[mdl] ${describeSetup(window.location.origin)}`);
  for (const w of setupWarnings(window.location.origin)) console.warn(`[mdl] ${w}`);
}
const TIMEOUT_MS = 15_000;

/** Bumped when the notice gains a new kind of data (2026-12: pilot invitations and feedback messages). */
export const PRIVACY_NOTICE_VERSION = "2026-12";

export type FieldProblem = { path: string; message: string };

export type ApiFailure =
  | { ok: false; reason: "validation"; problems: FieldProblem[] }
  | { ok: false; reason: "unauthenticated" | "forbidden" | "rate_limited" | "invalid_token" }
  | { ok: false; reason: "invalid_credentials" | "account_not_active" }
  | { ok: false; reason: "network" | "unavailable" }
  /** The Turnstile check on a public form did not pass, or could not be run. */
  | { ok: false; reason: "human_check" }
  /** Any other refusal the caller may want to react to (409 conflict, 404, 422, 503 …). `code` is the API's error code. */
  | {
      ok: false;
      reason: "rejected";
      status: number;
      code: string;
      problems: FieldProblem[];
      /** The API's own sentence, kept only for the codes in `SPEAKING_CODES` (it is written to be shown). */
      message?: string;
    };

export type ApiResult<T> = { ok: true; data: T } | ApiFailure;

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

interface ErrorEnvelope {
  error?: { code?: string; message?: string; details?: unknown };
}

/**
 * Errors whose message is written for the person looking at the screen and holds nothing private: what is wrong
 * with a pasted video link, or with uploading a file, and what to do about it. Everything else gets our own wording.
 */
const SPEAKING_CODES =
  /^(NOT_YOUTUBE|YOUTUBE_[A-Z_]+|UPLOADS?_[A-Z_]+|FILE_TOO_LARGE|STORAGE_UNAVAILABLE|ATTEMPTS_EXHAUSTED|QUIZ_ALREADY_PASSED|ALREADY_ACCEPTED|COURSE_NOT_COMPLETE|AGREEMENT_REQUIRED|ASSESSED_LESSON)$/;

function problemsOf(details: unknown): FieldProblem[] {
  if (!Array.isArray(details)) return [];
  return details.flatMap((item: unknown) => {
    if (typeof item !== "object" || item === null) return [];
    const { path, message } = item as { path?: unknown; message?: unknown };
    return typeof path === "string" && typeof message === "string" ? [{ path, message }] : [];
  });
}

export function failureFor(status: number, body: ErrorEnvelope): ApiFailure {
  const code = body.error?.code;
  const message = body.error?.message;
  if (
    status >= 400 &&
    code !== undefined &&
    message !== undefined &&
    message !== "" &&
    SPEAKING_CODES.test(code)
  )
    return { ok: false, reason: "rejected", status, code, problems: [], message };
  if (code === "TURNSTILE_FAILED" || code === "TURNSTILE_UNAVAILABLE")
    return { ok: false, reason: "human_check" };
  if (status === 400 && code === "INVALID_TOKEN") return { ok: false, reason: "invalid_token" };
  if (status === 400 && (code === "INVALID_CODE" || code === "CODE_ALREADY_USED"))
    return { ok: false, reason: "rejected", status, code, problems: [] };
  if (status === 400)
    return { ok: false, reason: "validation", problems: problemsOf(body.error?.details) };
  if (status === 401 && code === "INVALID_CREDENTIALS")
    return { ok: false, reason: "invalid_credentials" };
  if (status === 401) return { ok: false, reason: "unauthenticated" };
  if (status === 403 && code === "ACCOUNT_NOT_ACTIVE")
    return { ok: false, reason: "account_not_active" };
  if (
    status === 403 &&
    (code === "MFA_REQUIRED" ||
      code === "MFA_SETUP_REQUIRED" ||
      // The API wants a recent sign-in first: the account page answers by asking for the password.
      code === "REAUTH_REQUIRED" ||
      code === "MFA_REQUIRED_FOR_STAFF")
  )
    return {
      ok: false,
      reason: "rejected",
      status,
      code,
      problems: [],
    };
  // Sign-up during the pilot: the page needs the code to say what to do next (invitation or waiting list).
  if (status === 403 && (code === "INVITE_REQUIRED" || code === "COHORT_FULL"))
    return { ok: false, reason: "rejected", status, code, problems: [] };
  if (status === 403) return { ok: false, reason: "forbidden" };
  if (status === 429) return { ok: false, reason: "rate_limited" };
  if (status >= 400 && status < 500 && typeof code === "string")
    return {
      ok: false,
      reason: "rejected",
      status,
      code,
      problems: problemsOf(body.error?.details),
    };
  if (status === 503 && code === "REGISTRATION_CLOSED")
    return { ok: false, reason: "rejected", status, code, problems: [] };
  return { ok: false, reason: "unavailable" };
}

export async function request<T>(
  method: Method,
  path: string,
  body?: unknown,
  humanToken?: string,
): Promise<ApiResult<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${BASE_URL}/api/v1${path}`, {
      method,
      credentials: "include",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        // A cross-site form cannot add this header, which is what the API checks (CSRF defence).
        ...(method === "GET" ? {} : { "X-Requested-With": "mdl-web" }),
        ...(humanToken === undefined ? {} : { "X-Turnstile-Token": humanToken }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (response.ok) {
      const data: unknown =
        response.status === 204 ? undefined : await response.json().catch(() => undefined);
      return { ok: true, data: data as T };
    }
    const envelope = (await response.json().catch(() => ({}))) as ErrorEnvelope;
    return failureFor(response.status, envelope);
  } catch {
    return { ok: false, reason: "network" };
  } finally {
    clearTimeout(timer);
  }
}

/** Sends a file as the request body (the profile photo). Same cookie, CSRF header and failure handling. */
export async function requestFile<T>(
  method: "PUT",
  path: string,
  file: Blob,
): Promise<ApiResult<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS * 2);
  try {
    const response = await fetch(`${BASE_URL}/api/v1${path}`, {
      method,
      credentials: "include",
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "Content-Type": file.type,
        "X-Requested-With": "mdl-web",
      },
      body: file,
    });
    if (response.ok) {
      return { ok: true, data: (await response.json().catch(() => undefined)) as T };
    }
    const envelope = (await response.json().catch(() => ({}))) as ErrorEnvelope;
    return failureFor(response.status, envelope);
  } catch {
    return { ok: false, reason: "network" };
  } finally {
    clearTimeout(timer);
  }
}

export const ACCOUNT_CATEGORIES = [
  "individual",
  "learner",
  "professional",
  "instructor_mentor",
  "organization_representative",
  "client",
  "other",
] as const;
export type AccountCategory = (typeof ACCOUNT_CATEGORIES)[number];

export const CATEGORY_LABEL: Record<AccountCategory, string> = {
  individual: "Individual",
  learner: "Learner",
  professional: "Professional",
  instructor_mentor: "Instructor or mentor",
  organization_representative: "Organization representative",
  client: "Client",
  other: "Other",
};

export const SKILL_LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type SkillLevel = (typeof SKILL_LEVELS)[number];
export const SKILL_LEVEL_LABEL: Record<SkillLevel, string> = {
  beginner: "Beginner: I am just starting out",
  intermediate: "Intermediate: I know the basics",
  advanced: "Advanced: I want to go further",
};

export type Visibility = "public" | "members" | "private";
export const SHAREABLE_FIELDS = [
  "email",
  "phone",
  "bio",
  "organization",
  "city",
  "skills",
  "interests",
] as const;
export type ShareableField = (typeof SHAREABLE_FIELDS)[number];

export interface Privacy {
  visibility: Visibility;
  discoverable: boolean;
  showOnlineStatus: boolean;
  show: Record<ShareableField, boolean>;
}
export interface Notifications {
  email: boolean;
  inApp: boolean;
  push: boolean;
}

export interface RegisterInput {
  email: string;
  password: string;
  displayName: string;
  username: string;
  country: string;
  categories: AccountCategory[];
  ageBracket: "under_16" | "16_plus";
  guardianEmail?: string;
  phone?: string;
  organization?: string;
  city?: string;
  referralCode?: string;
  /** Single-use pilot invitation. Only needed while sign-up is by invitation. */
  inviteCode?: string;
  /** Accepting the Terms of Service and the Privacy Notice. */
  consent: true;
  privacyNoticeVersion: string;
}

export interface Profile {
  email: string;
  displayName: string;
  /** Null for accounts made before usernames existed; the account page asks for one. */
  username: string | null;
  roles: string[];
  pendingEmail: string | null;
  mfaEnabled: boolean;
  phone: string | null;
  country: string | null;
  language: "en" | "rw" | "fr";
  timeZone: string;
  city: string | null;
  organization: string | null;
  bio: string | null;
  skills: string[];
  interests: string[];
  /** Self-assessed starting level and goal (L5). Private: never part of a public profile. */
  skillLevel: SkillLevel | null;
  learningGoal: string | null;
  categories: AccountCategory[];
  privacy: Privacy;
  notifications: Notifications;
  /** Changes whenever the photo does. Null when there is none. */
  avatarVersion: number | null;
  profileComplete: boolean;
  ageBracket: "under_16" | "16_plus";
  emailVerified: boolean;
  /** False for accounts created with Google, GitHub... until they add a password. */
  hasPassword: boolean;
  guardianConsentRecorded: boolean;
  consents: {
    type: "service" | "marketing";
    noticeVersion: string;
    at: string;
    withdrawnAt: string | null;
  }[];
}

/** The fields the Personal Information page can change. `null` (or an empty box) removes an optional one. */
export interface ProfilePatch {
  displayName?: string;
  username?: string;
  phone?: string | null;
  country?: string;
  language?: "en" | "rw" | "fr";
  timeZone?: string;
  city?: string | null;
  organization?: string | null;
  bio?: string | null;
  skills?: string[];
  interests?: string[];
  skillLevel?: SkillLevel | null;
  learningGoal?: string | null;
  categories?: AccountCategory[];
}

export interface SessionInfo {
  id: string;
  device: string;
  place: string | null;
  network: string;
  signedInAt: string;
  lastActiveAt: string;
  current: boolean;
}

export interface ActivityPage {
  total: number;
  page: number;
  pageSize: number;
  failedSignInsLast24h: number;
  items: {
    id: string;
    at: string;
    title: string;
    outcome: "success" | "failure";
    network: string;
  }[];
}

export interface PublicProfile {
  username: string | null;
  displayName: string;
  country: string | null;
  categories: AccountCategory[];
  bio: string | null;
  organization: string | null;
  city: string | null;
  skills: string[];
  interests: string[];
  email: string | null;
  phone: string | null;
  avatarVersion: number | null;
  online: boolean | null;
}

/** Where a member's photo is served. The version in the address makes a new photo replace the cached one. */
export const avatarUrl = (username: string, version: number | null): string | null =>
  version === null ? null : `${BASE_URL}/api/v1/profiles/${username}/avatar?v=${String(version)}`;

export const api = {
  leads: {
    submit: (payload: Record<string, unknown>, humanToken?: string) =>
      request<{ status: string }>("POST", "/leads", payload, humanToken),
  },
  auth: {
    register: (input: RegisterInput, humanToken?: string) =>
      request<{ status: string }>("POST", "/auth/register", input, humanToken),
    resendVerification: (email: string, humanToken?: string) =>
      request<{ status: string }>("POST", "/auth/verify-email/resend", { email }, humanToken),
    verifyEmail: (token: string) =>
      request<{ status: string }>("POST", "/auth/verify-email", { token }),
    confirmGuardian: (token: string) =>
      request<{ status: string }>("POST", "/auth/guardian/confirm", { token }),
    login: (email: string, password: string, humanToken?: string) =>
      request<{ status: "signed_in" } | { status: "mfa_required"; mfaToken: string }>(
        "POST",
        "/auth/login",
        { email, password },
        humanToken,
      ),
    /** Second step for accounts with two-step verification: an authenticator or recovery code. */
    loginMfa: (mfaToken: string, code: string, method: "code" | "email" = "code") =>
      request<{ status: string }>("POST", "/auth/login/mfa", { mfaToken, code, method }),
    /** Emails a one-time sign-in code to the account's verified address (second step of a sign-in). */
    loginMfaEmail: (mfaToken: string) =>
      request<{ status: string; sentTo: string }>("POST", "/auth/login/mfa/email", { mfaToken }),
    confirmEmailChange: (token: string) =>
      request<{ status: string }>("POST", "/auth/email-change/confirm", { token }),
    usernameAvailable: (username: string) =>
      request<{ available: boolean; reason?: string }>(
        "GET",
        `/auth/username-available?u=${encodeURIComponent(username)}`,
      ),
    logout: () => request<undefined>("POST", "/auth/logout", {}),
    forgotPassword: (email: string, humanToken?: string) =>
      request<{ status: string }>("POST", "/auth/password/forgot", { email }, humanToken),
    resetPassword: (token: string, password: string) =>
      request<{ status: string }>("POST", "/auth/password/reset", { token, password }),
  },
  profiles: {
    get: (username: string) =>
      request<{ profile: PublicProfile }>("GET", `/profiles/${encodeURIComponent(username)}`),
    search: (q: string) =>
      request<{ profiles: PublicProfile[] }>("GET", `/profiles?q=${encodeURIComponent(q)}`),
  },
  users: {
    me: () => request<{ user: Profile }>("GET", "/users/me"),
    setMarketingConsent: (granted: boolean) =>
      request<undefined>("PUT", "/users/me/consents/marketing", {
        granted,
        privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
      }),
    exportData: () => request<unknown>("GET", "/users/me/export"),
    updateProfile: (patch: ProfilePatch) => request<{ user: Profile }>("PATCH", "/users/me", patch),
    updatePrivacy: (change: {
      visibility?: Visibility;
      discoverable?: boolean;
      showOnlineStatus?: boolean;
      show?: Partial<Record<ShareableField, boolean>>;
    }) => request<{ privacy: Privacy }>("PUT", "/users/me/privacy", change),
    updateNotifications: (change: Partial<Notifications>) =>
      request<{ notifications: Notifications }>("PUT", "/users/me/notifications", change),
    uploadAvatar: (file: Blob) =>
      requestFile<{ avatarVersion: number }>("PUT", "/users/me/avatar", file),
    removeAvatar: () => request<undefined>("DELETE", "/users/me/avatar"),
    deletionInfo: () =>
      request<{ graceDays: number; removed: string[]; kept: string[] }>(
        "GET",
        "/users/me/deletion-info",
      ),
    /** "Confirm it's you": a password, or a code for accounts that have no password. */
    reauth: (proof: { password: string } | { code: string }) =>
      request<undefined>("POST", "/users/me/reauth", proof),
    changePassword: (input: { currentPassword?: string; newPassword: string }) =>
      request<undefined>("POST", "/users/me/password", input),
    requestEmailChange: (newEmail: string) =>
      request<{ status: string }>("POST", "/users/me/email", { newEmail }),
    cancelEmailChange: () => request<undefined>("DELETE", "/users/me/email"),
    sessions: () => request<{ sessions: SessionInfo[] }>("GET", "/users/me/sessions"),
    revokeSession: (id: string) => request<undefined>("DELETE", `/users/me/sessions/${id}`),
    signOutDevices: (keepCurrent: boolean) =>
      request<undefined>("POST", "/users/me/sessions/sign-out", { keepCurrent }),
    activity: (page = 1) =>
      request<ActivityPage>("GET", `/users/me/security-activity?page=${String(page)}&pageSize=10`),
    mfaStatus: () =>
      request<{
        enabled: boolean;
        recoveryCodesLeft: number;
        required: boolean;
        methods: { id: "app" | "recovery" | "email"; label: string; available: boolean }[];
      }>("GET", "/users/me/mfa"),
    mfaSetup: () =>
      request<{ secret: string; otpauthUri: string }>("POST", "/users/me/mfa/setup", {}),
    mfaEnable: (code: string) =>
      request<{ recoveryCodes: string[] }>("POST", "/users/me/mfa/enable", { code }),
    mfaDisable: (code: string) => request<undefined>("POST", "/users/me/mfa/disable", { code }),
    mfaNewRecoveryCodes: (code: string) =>
      request<{ recoveryCodes: string[] }>("POST", "/users/me/mfa/recovery-codes", { code }),
    deactivate: () => request<undefined>("POST", "/users/me/deactivate", {}),
    /** Accounts with a password confirm with it; accounts without one confirm by typing their email address. */
    deleteAccount: (proof: { password: string } | { confirmEmail: string }) =>
      request<undefined>("DELETE", "/users/me", proof),
  },
};
