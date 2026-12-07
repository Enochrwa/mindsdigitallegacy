/**
 * Roles are coarse job titles; what each may do is decided in modules/auth/permissions.ts.
 *  - learner, intern: self-service only
 *  - supervisor: reserved for the internship programme (Sprint 4)
 *  - instructor: guest instructors and mentors; may open the console but only edit courses they own (Sprint 8)
 *  - support: reads users, leads and referrals, handles the review queue
 *  - editor: manages academy content
 *  - admin: everything, including roles and settings
 */
export const ROLES = [
  "learner",
  "intern",
  "supervisor",
  "instructor",
  "support",
  "editor",
  "admin",
] as const;
export type Role = (typeof ROLES)[number];

export type ConsentType = "service" | "marketing";

export interface Consent {
  type: ConsentType;
  noticeVersion: string;
  at: Date;
  withdrawnAt?: Date | undefined;
}

/** Authenticator-app second factor. The secret is stored encrypted; recovery codes only as hashes. */
export interface TotpState {
  secretEnc: string;
  /** Unset until the first code is confirmed, so a half-finished setup protects nothing. */
  enabledAt?: Date | undefined;
  recoveryHashes: string[];
  /** Last accepted 30-second step, so one code cannot be replayed. */
  lastStep?: number | undefined;
}

/**
 * What a person says they are using MDL for. Self-described and never a permission: access is decided by `roles`,
 * which only staff can change. A person may pick several, and may change them later.
 */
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

/** Self-assessed starting point for learning (L5). Never a permission and never shown to other people. */
export const SKILL_LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type SkillLevel = (typeof SKILL_LEVELS)[number];

export const LANGUAGES = ["en", "rw", "fr"] as const;
export type Language = (typeof LANGUAGES)[number];

export const VISIBILITIES = ["public", "members", "private"] as const;
export type Visibility = (typeof VISIBILITIES)[number];

/** Optional profile fields a person can choose to show on their profile page. */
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

export interface PrivacySettings {
  visibility: Visibility;
  /** Whether the profile may appear in member search. Only meaningful when visibility is not private. */
  discoverable: boolean;
  showOnlineStatus: boolean;
  show: Record<ShareableField, boolean>;
}

/** Security notices are always sent and cannot be switched off, so they are not a setting here. */
export interface NotificationPrefs {
  email: boolean;
  inApp: boolean;
  push: boolean;
}

export interface AvatarMeta {
  contentType: "image/png" | "image/jpeg" | "image/webp";
  updatedAt: Date;
}

/** Email and phone are private until the person chooses otherwise. Everything else follows visibility. */
export const defaultPrivacy = (under16: boolean): PrivacySettings => ({
  visibility: under16 ? "private" : "members",
  discoverable: false,
  showOnlineStatus: false,
  show: {
    email: false,
    phone: false,
    bio: true,
    organization: true,
    city: true,
    skills: true,
    interests: true,
  },
});

export const defaultNotifications = (): NotificationPrefs => ({
  email: true,
  inApp: true,
  push: false,
});

export interface User {
  id: string;
  email: string;
  emailVerifiedAt?: Date | undefined;
  passwordHash: string;
  displayName: string;
  /** Unique, lower-case. Missing only on accounts made before usernames existed; they are asked to add one. */
  username?: string | undefined;
  phone?: string | undefined;
  /** ISO 3166-1 alpha-2, for example "RW". */
  country?: string | undefined;
  language: Language;
  /** IANA name, for example "Africa/Kigali". */
  timeZone: string;
  city?: string | undefined;
  organization?: string | undefined;
  bio?: string | undefined;
  skills: string[];
  interests: string[];
  /** What the person says they can already do with computers. Optional: not needed to register. */
  skillLevel?: SkillLevel | undefined;
  /** What they want to learn, in their own words (up to 200 characters). Optional. */
  learningGoal?: string | undefined;
  categories: AccountCategory[];
  privacy: PrivacySettings;
  notifications: NotificationPrefs;
  avatar?: AvatarMeta | undefined;
  /** Set when the person pauses their account. Signing in again switches it back on. */
  deactivatedAt?: Date | undefined;
  /** An email change waiting for the new mailbox to confirm. Only a hash of the link token is kept. */
  pendingEmail?: { email: string; tokenHash: string; expiresAt: Date } | undefined;
  roles: Role[];
  ageBracket: "under_16" | "16_plus";
  guardian?:
    { email: string; consentAt?: Date | undefined; method?: string | undefined } | undefined;
  consents: Consent[];
  failedLogins: number;
  lockedUntil?: Date | undefined;
  deletedAt?: Date | undefined;
  /** Set by staff. A suspended account cannot sign in and its sessions are revoked. */
  suspendedAt?: Date | undefined;
  suspendedReason?: string | undefined;
  totp?: TotpState | undefined;
  createdAt: Date;
}

/** Social-only accounts have an empty password hash and can never pass a password check. */
export const hasPassword = (user: Pick<User, "passwordHash">): boolean => user.passwordHash !== "";

/** Fields that have a sensible default, so callers creating an account need not supply them. */
type Defaulted =
  "language" | "timeZone" | "skills" | "interests" | "categories" | "privacy" | "notifications";
export type NewUser = Omit<User, "id" | "createdAt" | "failedLogins" | Defaulted> &
  Partial<Pick<User, Defaulted>>;

/** Fills in the defaults. Both repositories call this, so a new account looks the same everywhere. */
export function withProfileDefaults(
  input: NewUser,
): Omit<User, "id" | "createdAt" | "failedLogins"> {
  return {
    ...input,
    language: input.language ?? "en",
    timeZone: input.timeZone ?? "Africa/Kigali",
    skills: input.skills ?? [],
    interests: input.interests ?? [],
    categories: input.categories ?? [],
    privacy: input.privacy ?? defaultPrivacy(input.ageBracket === "under_16"),
    notifications: input.notifications ?? defaultNotifications(),
  };
}

/** Active = verified email, guardian consent when under 16, and not deleted. */
export function isActive(user: User): boolean {
  if (user.deletedAt !== undefined || user.suspendedAt !== undefined) return false;
  if (user.emailVerifiedAt === undefined) return false;
  if (user.ageBracket === "under_16" && user.guardian?.consentAt === undefined) return false;
  return true;
}

export class DuplicateUsernameError extends Error {
  constructor() {
    super("duplicate username");
    this.name = "DuplicateUsernameError";
  }
}

export class DuplicateEmailError extends Error {
  constructor() {
    super("duplicate email");
    this.name = "DuplicateEmailError";
  }
}
