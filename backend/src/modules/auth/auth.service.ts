import { AppError } from "../../core/errors.js";
import { checkPassword } from "../../core/security/passwordPolicy.js";
import type { BreachChecker } from "../../core/security/breach.js";
import type { PasswordHasher } from "../../core/security/password.js";
import { generateToken, hashToken, ipPrefix } from "../../core/security/tokens.js";
import type { AuditAction, AuditLog, AuditMeta } from "../audit/audit.js";
import { isStaff } from "./permissions.js";
import { describeDevice } from "./device.js";
import { randomInt } from "node:crypto";
import {
  EMAIL_CODE_RESEND_MS,
  EMAIL_CODE_TTL_MS,
  checkEmailCode,
  checkSecondFactor,
  emailCodeHash,
  maskEmail,
  secondFactorError,
} from "./mfa.js";
import type { SecretBox } from "../admin/totp.js";
import type { SessionRepository } from "../sessions/sessions.types.js";
import type { UserRepository } from "../users/users.repository.js";
import {
  DuplicateEmailError,
  DuplicateUsernameError,
  hasPassword,
  isActive,
} from "../users/users.types.js";
import type { AccountCategory, User } from "../users/users.types.js";
import type { AuthTokenRepository, TokenPurpose } from "./authTokens.js";
import type { RegisterInput } from "./auth.schema.js";
import type { Mailer } from "./mailer.js";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Session lifetimes (LLD section 4). The learner absolute limit is a choice made here: review it. */
export const SESSION_POLICY = {
  learner: { idleMs: 30 * DAY, absoluteMs: 90 * DAY },
  admin: { idleMs: 12 * HOUR, absoluteMs: 7 * DAY },
  rotateAfterMs: DAY,
  /** A just-rotated id is still accepted briefly so parallel browser requests do not trip reuse detection. */
  reuseGraceMs: 10_000,
} as const;

const TOKEN_TTL_MS: Record<TokenPurpose, number> = {
  verify_email: DAY,
  reset_password: HOUR,
  guardian_consent: 7 * DAY,
  login_mfa: 5 * 60_000,
  login_mfa_email: EMAIL_CODE_TTL_MS,
};

/** How long after a sign-in or a "confirm it's you" step a sensitive change is still allowed without asking again. */
export const REAUTH_WINDOW_MS = 10 * 60_000;

const LOCK_AFTER_FAILURES = 5;
const LOCK_BASE_MS = 30_000;
const LOCK_MAX_MS = 15 * 60_000;

export const PRIVACY_NOTICE_VERSION_FALLBACK = "unversioned";

export interface RequestContext {
  ip: string | undefined;
  userAgent: string | undefined;
  requestId: string;
  /** Two-letter country hint from the hosting platform, when there is one. */
  place?: string | undefined;
}

export interface AuthenticatedSession {
  user: User;
  sessionFamily: string;
  mfaVerifiedAt?: Date | undefined;
  reauthAt?: Date | undefined;
  /** Present when the session id was rotated; the caller must set the new cookie. */
  rotated?: { token: string; maxAgeSeconds: number };
}

export interface LoginResult {
  user: User;
  token: string;
  maxAgeSeconds: number;
}

/** A password sign-in either opens a session, or asks for the authenticator code first. */
export type LoginOutcome =
  ({ kind: "session" } & LoginResult) | { kind: "mfa_required"; mfaToken: string };

export interface AuthDeps {
  users: UserRepository;
  sessions: SessionRepository;
  tokens: AuthTokenRepository;
  audit: AuditLog;
  mailer: Mailer;
  hasher: PasswordHasher;
  breach: BreachChecker;
  /** Opens stored authenticator secrets for the sign-in code step. */
  secretBox: SecretBox;
  /**
   * Optional side effects owned by other modules (referrals). They run after the main action has
   * succeeded and must never make it fail, so errors are swallowed here and surface in their own logs.
   */
  hooks?: {
    registered?: (user: User, referralCode: string, ctx: RequestContext) => Promise<void>;
    activated?: (userId: string) => Promise<void>;
    /**
     * Pilot: takes the invitation right before the account is created. Throws to refuse the sign-up (not
     * swallowed). The returned admission is bound to the new account, or released if none was made.
     */
    admit?: (
      inviteCode: string | undefined,
    ) => Promise<{ bind(userId: string): Promise<void>; release(): Promise<void> } | undefined>;
  };
  /**
   * Says whether another message of this kind may go to this address. Anyone can ask for these mails for
   * any address, from any number of machines, so a per-IP limit is not enough.
   */
  mailBudget?: (purpose: "verify" | "reset" | "existing", email: string) => Promise<boolean>;
  now?: () => Date;
}

const invalidCredentials = (): AppError =>
  new AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
const breachedPassword = (): AppError =>
  new AppError(400, "VALIDATION_ERROR", "Some fields are invalid.", [
    {
      path: "password",
      message: "This password has appeared in a data breach. Choose a different one.",
    },
  ]);
const usernameTaken = (): AppError =>
  new AppError(409, "USERNAME_TAKEN", "That username is not available.", [
    { path: "username", message: "That username is not available. Try another." },
  ]);
const invalidToken = (): AppError =>
  new AppError(400, "INVALID_TOKEN", "This link is invalid or has expired.");

function policyFor(user: User): (typeof SESSION_POLICY)["learner"] {
  return isStaff(user.roles) ? SESSION_POLICY.admin : SESSION_POLICY.learner;
}

export function createAuthService(deps: AuthDeps) {
  const { users, sessions, tokens, audit, mailer, hasher, breach } = deps;
  const now = deps.now ?? ((): Date => new Date());
  const mayMail = deps.mailBudget ?? (() => Promise.resolve(true));
  const noticeExisting = async (email: string): Promise<void> => {
    if (await mayMail("existing", email)) await mailer.sendExistingAccountNotice(email);
  };
  const safely = async (work: (() => Promise<void> | undefined) | undefined): Promise<void> => {
    try {
      await work?.();
    } catch {
      // Best effort: see AuthDeps.hooks.
    }
  };

  // When an emailed two-step code was last requested, per account (a one-minute cool-down; each instance keeps its
  // own list, and the shared per-address limiter on the route covers the rest).
  const emailCodeSentAt = new Map<string, number>();

  // A real hash computed once, verified against when the account does not exist, so "no such user"
  // and "wrong password" cost the same time.
  let dummyHash: Promise<string> | undefined;
  const getDummyHash = (): Promise<string> =>
    (dummyHash ??= hasher.hash("dummy-password-for-timing"));

  async function record(
    action: AuditAction,
    ctx: RequestContext,
    outcome: "success" | "failure",
    actorId?: string,
    meta?: AuditMeta,
  ): Promise<void> {
    await audit.append({
      at: now(),
      actorId,
      action,
      requestId: ctx.requestId,
      ipPrefix: ipPrefix(ctx.ip),
      outcome,
      meta,
    });
  }

  async function issueToken(userId: string, purpose: TokenPurpose): Promise<string> {
    const token = generateToken();
    await tokens.create({
      userId,
      purpose,
      tokenHash: hashToken(token),
      expiresAt: new Date(now().getTime() + TOKEN_TTL_MS[purpose]),
    });
    return token;
  }

  async function startSession(
    user: User,
    ctx: RequestContext,
    family?: string,
    startedAt?: Date,
    mfaVerifiedAt?: Date,
    reauthAt?: Date,
  ) {
    const policy = policyFor(user);
    const at = now();
    const token = generateToken();
    const absoluteExpiresAt = startedAt
      ? new Date(startedAt.getTime() + policy.absoluteMs)
      : new Date(at.getTime() + policy.absoluteMs);
    const expiresAt = new Date(Math.min(at.getTime() + policy.idleMs, absoluteExpiresAt.getTime()));
    await sessions.create({
      userId: user.id,
      tokenHash: hashToken(token),
      family: family ?? generateToken(),
      createdAt: at,
      lastUsedAt: at,
      expiresAt,
      absoluteExpiresAt,
      userAgentSummary: describeDevice(ctx.userAgent),
      ipPrefix: ipPrefix(ctx.ip),
      place: ctx.place,
      mfaVerifiedAt,
      reauthAt,
    });
    return { token, maxAgeSeconds: Math.floor((expiresAt.getTime() - at.getTime()) / 1000) };
  }

  /** Opens the session, and switches a paused account back on: signing in again is how it is reactivated. */
  async function openSession(
    user: User,
    ctx: RequestContext,
    mfaVerifiedAt?: Date,
  ): Promise<LoginResult> {
    if (user.deactivatedAt !== undefined) {
      await users.setDeactivated(user.id, undefined);
      await record("user.reactivate", ctx, "success", user.id);
    }
    const at = now();
    // A fresh sign-in counts as proof of identity for the next few minutes (REAUTH_WINDOW_MS).
    const session = await startSession(user, ctx, undefined, undefined, mfaVerifiedAt, at);
    return { user, ...session };
  }

  return {
    /**
     * Always resolves the same way for new and existing addresses (no account enumeration). An existing
     * owner is told by email instead. Policy violations on the password are reported, because they
     * reveal nothing about other accounts.
     */
    async register(input: RegisterInput, ctx: RequestContext): Promise<void> {
      const problem = checkPassword(input.password, {
        email: input.email,
        displayName: input.displayName,
      });
      if (problem !== undefined) {
        throw new AppError(400, "VALIDATION_ERROR", "Some fields are invalid.", [
          { path: "password", message: problem },
        ]);
      }
      if (await breach.isBreached(input.password)) throw breachedPassword();
      if ((await users.findByUsername(input.username)) !== null) throw usernameTaken();
      // Hash before looking the address up so both branches take similar time.
      const passwordHash = await hasher.hash(input.password);
      const at = now();

      const existing = await users.findByEmail(input.email);
      if (existing !== null) {
        await noticeExisting(input.email);
        await record("auth.register", ctx, "failure", undefined, { reason: "email_exists" });
        return;
      }

      const admission = await deps.hooks?.admit?.(input.inviteCode);
      let user: User;
      try {
        user = await users.create({
          email: input.email,
          passwordHash,
          displayName: input.displayName,
          username: input.username,
          country: input.country,
          categories: input.categories,
          organization: input.organization,
          city: input.city,
          roles: ["learner"],
          ageBracket: input.ageBracket,
          guardian: input.guardianEmail === undefined ? undefined : { email: input.guardianEmail },
          consents: [{ type: "service", noticeVersion: input.privacyNoticeVersion, at }],
          emailVerifiedAt: undefined,
          phone: input.phone,
          lockedUntil: undefined,
          deletedAt: undefined,
        });
      } catch (err) {
        await admission?.release();
        if (err instanceof DuplicateEmailError) {
          await noticeExisting(input.email);
          return;
        }
        if (err instanceof DuplicateUsernameError) throw usernameTaken();
        throw err;
      }
      await safely(() => admission?.bind(user.id));

      await mailer.sendVerification(user.email, await issueToken(user.id, "verify_email"));
      if (user.ageBracket === "under_16" && user.guardian !== undefined) {
        await mailer.sendGuardianConsent(
          user.guardian.email,
          user.displayName,
          await issueToken(user.id, "guardian_consent"),
        );
      }
      await record("auth.register", ctx, "success", user.id);
      const code = input.referralCode;
      if (code !== undefined && code !== "") {
        await safely(() => deps.hooks?.registered?.(user, code, ctx));
      }
    },

    async verifyEmail(token: string, ctx: RequestContext): Promise<void> {
      const userId = await tokens.consume("verify_email", hashToken(token), now());
      if (userId === null) throw invalidToken();
      await users.markEmailVerified(userId, now());
      await record("auth.verify_email", ctx, "success", userId);
      await safely(() => deps.hooks?.activated?.(userId));
    },

    /** For people whose first verification mail was lost. Same answer whether or not the address exists. */
    async resendVerification(email: string, ctx: RequestContext): Promise<void> {
      const user = await users.findByEmail(email);
      if (
        user !== null &&
        user.deletedAt === undefined &&
        user.emailVerifiedAt === undefined &&
        (await mayMail("verify", email))
      ) {
        await mailer.sendVerification(user.email, await issueToken(user.id, "verify_email"));
      }
      await record("auth.verify_email", ctx, "failure", user?.id, { reason: "resend_requested" });
    },

    async confirmGuardian(token: string, ctx: RequestContext): Promise<void> {
      const userId = await tokens.consume("guardian_consent", hashToken(token), now());
      if (userId === null) throw invalidToken();
      await users.recordGuardianConsent(userId, now(), "email_link");
      await record("auth.guardian_consent", ctx, "success", userId);
      await safely(() => deps.hooks?.activated?.(userId));
    },

    /**
     * Opens a session for someone a sign-in provider has already identified (Google, GitHub...). The same
     * "is this account usable" rules as a password sign-in apply: verified email, guardian consent, not
     * suspended or deleted. Staff still pass the console's second factor afterwards.
     */
    async signInVerified(user: User, method: string, ctx: RequestContext): Promise<LoginResult> {
      if (user.deletedAt !== undefined) throw invalidCredentials();
      if (!isActive(user)) {
        await record("auth.oauth.failure", ctx, "failure", user.id, {
          reason: "inactive",
          detail: method,
        });
        throw new AppError(
          403,
          "ACCOUNT_NOT_ACTIVE",
          "Your account is not active yet. Check your email, or your guardian's confirmation.",
        );
      }
      const result = await openSession(user, ctx);
      await record("auth.oauth.login", ctx, "success", user.id, { detail: method });
      return result;
    },

    /**
     * Sign-in through a connected account (Google, GitHub and so on) for someone who already has an MDL
     * account. If that person turned on two-step verification, the provider is not enough: no session is opened
     * and a one-time token is returned instead, to be exchanged with their authenticator (or recovery) code at
     * `POST /auth/login/mfa`, exactly like a password sign-in. Staff pass their second factor at the admin
     * console, so for them nothing changes.
     */
    async signInProvider(
      user: User,
      method: string,
      ctx: RequestContext,
    ): Promise<
      { kind: "session"; login: LoginResult } | { kind: "mfa_required"; mfaToken: string }
    > {
      if (user.deletedAt !== undefined) throw invalidCredentials();
      if (!isActive(user)) {
        await record("auth.oauth.failure", ctx, "failure", user.id, {
          reason: "inactive",
          detail: method,
        });
        throw new AppError(
          403,
          "ACCOUNT_NOT_ACTIVE",
          "Your account is not active yet. Check your email, or your guardian's confirmation.",
        );
      }
      if (user.totp?.enabledAt !== undefined && !isStaff(user.roles)) {
        await record("auth.oauth.login", ctx, "success", user.id, {
          detail: `${method}, waiting for two-step code`,
        });
        return { kind: "mfa_required", mfaToken: await issueToken(user.id, "login_mfa") };
      }
      const login = await openSession(user, ctx);
      await record("auth.oauth.login", ctx, "success", user.id, { detail: method });
      return { kind: "session", login };
    },

    /**
     * Creates an account for a person a provider identified and whose email is proven (by the provider or
     * by a code sent to the mailbox). No password: they can add one later with "forgot password".
     * Under-16s still need their guardian's confirmation before the account works.
     */
    async registerFromIdentity(
      input: {
        email: string;
        displayName: string;
        username: string;
        country: string;
        categories: AccountCategory[];
        ageBracket: "under_16" | "16_plus";
        guardianEmail?: string | undefined;
        privacyNoticeVersion: string;
        referralCode?: string | undefined;
        inviteCode?: string | undefined;
        method: string;
      },
      ctx: RequestContext,
    ): Promise<User> {
      const admission = await deps.hooks?.admit?.(input.inviteCode);
      const at = now();
      let user: User;
      try {
        user = await users.create({
          email: input.email,
          passwordHash: "",
          displayName: input.displayName,
          username: input.username,
          country: input.country,
          categories: input.categories,
          roles: ["learner"],
          ageBracket: input.ageBracket,
          guardian: input.guardianEmail === undefined ? undefined : { email: input.guardianEmail },
          consents: [{ type: "service", noticeVersion: input.privacyNoticeVersion, at }],
          emailVerifiedAt: at,
          phone: undefined,
          lockedUntil: undefined,
          deletedAt: undefined,
        });
      } catch (err) {
        await admission?.release();
        if (err instanceof DuplicateEmailError) {
          throw new AppError(409, "ACCOUNT_EXISTS", "An account with this email already exists.");
        }
        if (err instanceof DuplicateUsernameError) throw usernameTaken();
        throw err;
      }
      await safely(() => admission?.bind(user.id));
      if (user.ageBracket === "under_16" && user.guardian !== undefined) {
        await mailer.sendGuardianConsent(
          user.guardian.email,
          user.displayName,
          await issueToken(user.id, "guardian_consent"),
        );
      }
      await record("auth.oauth.signup", ctx, "success", user.id, { detail: input.method });
      const code = input.referralCode;
      if (code !== undefined && code !== "") {
        await safely(() => deps.hooks?.registered?.(user, code, ctx));
      }
      if (isActive(user)) await safely(() => deps.hooks?.activated?.(user.id));
      return user;
    },

    async login(email: string, password: string, ctx: RequestContext): Promise<LoginOutcome> {
      const user = await users.findByEmail(email);
      // Accounts without a password (social sign-in only) are checked against a dummy hash like unknown
      // addresses, so timing gives nothing away, and the result is forced to "wrong password".
      const canUsePassword = user !== null && user.deletedAt === undefined && hasPassword(user);
      const stored = canUsePassword ? user.passwordHash : await getDummyHash();
      const passwordOk = (await hasher.verify(password, stored)) && canUsePassword;
      const at = now();

      if (user === null || user.deletedAt !== undefined) {
        await record("auth.login.failure", ctx, "failure", undefined, { reason: "unknown" });
        throw invalidCredentials();
      }
      // Locked accounts answer exactly like a wrong password, even for the right one.
      if (user.lockedUntil !== undefined && user.lockedUntil > at) {
        await record("auth.login.failure", ctx, "failure", user.id, { reason: "locked" });
        throw invalidCredentials();
      }
      if (!passwordOk) {
        const failures = await users.incrementFailedLogins(user.id);
        if (failures >= LOCK_AFTER_FAILURES) {
          const wait = Math.min(LOCK_BASE_MS * 2 ** (failures - LOCK_AFTER_FAILURES), LOCK_MAX_MS);
          await users.lockUntil(user.id, new Date(at.getTime() + wait));
        }
        await record("auth.login.failure", ctx, "failure", user.id, { reason: "password" });
        throw invalidCredentials();
      }
      // The password is proven, so it is safe to say why the account cannot be used yet.
      if (!isActive(user)) {
        await record("auth.login.failure", ctx, "failure", user.id, { reason: "inactive" });
        throw new AppError(
          403,
          "ACCOUNT_NOT_ACTIVE",
          "Your account is not active yet. Check your email for the verification link, or your guardian's confirmation.",
        );
      }

      // Two-step verification, when the person turned it on. Staff pass their second factor at the admin
      // console instead (modules/admin), so their sign-in is unchanged. The failure counter is NOT reset here:
      // it resets only after the code is also right, so the password cannot be reused to reset code guesses.
      if (user.totp?.enabledAt !== undefined && !isStaff(user.roles)) {
        return { kind: "mfa_required", mfaToken: await issueToken(user.id, "login_mfa") };
      }

      if (user.failedLogins > 0 || user.lockedUntil !== undefined)
        await users.clearLoginState(user.id);

      const result = await openSession(user, ctx);
      await record("auth.login.success", ctx, "success", user.id);
      return { kind: "session", ...result };
    },

    /**
     * Second step of a sign-in: a code that goes with the one-time token. Three ways to give it, all behind the
     * same lock-out: the authenticator app's 6 digits, one of the recovery codes, or (`method: "email"`) the
     * 6 digits emailed by `sendMfaEmailCode`.
     */
    async loginMfa(
      mfaToken: string,
      code: string,
      ctx: RequestContext,
      method: "code" | "email" = "code",
    ): Promise<LoginResult> {
      const hash = hashToken(mfaToken);
      const userId = await tokens.peek("login_mfa", hash, now());
      const user = userId === null ? null : await users.findById(userId);
      if (user === null || user.deletedAt !== undefined || !isActive(user)) throw invalidToken();

      const result =
        method === "email"
          ? await checkEmailCode({ users, tokens, now }, user, code)
          : await checkSecondFactor({ users, secretBox: deps.secretBox, now }, user, code);
      if (!result.ok) {
        await record("auth.mfa.failure", ctx, "failure", user.id, {
          reason: result.locked ? "locked" : result.alreadyUsed === true ? "reused" : "code",
          detail: method,
        });
        throw secondFactorError(result);
      }
      // Spend the token only now, so a typo does not force the person to start again.
      if ((await tokens.consume("login_mfa", hash, now())) === null) throw invalidToken();
      const session = await openSession(user, ctx, now());
      await record("auth.mfa.login", ctx, "success", user.id, {
        detail:
          method === "email"
            ? "email code"
            : result.usedRecoveryCode
              ? `recovery code, ${String(result.recoveryLeft)} left`
              : "app",
      });
      return session;
    },

    /**
     * Emails a one-time code to the account's verified address, for a person who is at the second step of a sign-in
     * and cannot use their authenticator app or recovery codes. Needs the one-time sign-in token (so the password or
     * connected account was already accepted). A new code can be requested once a minute; each works once for 10
     * minutes. Returns the masked address the code went to.
     */
    async sendMfaEmailCode(mfaToken: string, ctx: RequestContext): Promise<{ sentTo: string }> {
      const userId = await tokens.peek("login_mfa", hashToken(mfaToken), now());
      const user = userId === null ? null : await users.findById(userId);
      if (user === null || user.deletedAt !== undefined || !isActive(user)) throw invalidToken();
      if (user.lockedUntil !== undefined && user.lockedUntil > now()) {
        throw new AppError(
          429,
          "TOO_MANY_ATTEMPTS",
          "Too many wrong codes. Wait about 15 minutes, then try again.",
        );
      }
      const last = emailCodeSentAt.get(user.id);
      if (last !== undefined && now().getTime() - last < EMAIL_CODE_RESEND_MS) {
        throw new AppError(
          429,
          "TOO_MANY_REQUESTS",
          "A code was just sent. Check your inbox (and spam), or wait a minute to ask for another.",
        );
      }
      emailCodeSentAt.set(user.id, now().getTime());
      const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
      await tokens.create({
        userId: user.id,
        purpose: "login_mfa_email",
        tokenHash: emailCodeHash(user.id, code),
        expiresAt: new Date(now().getTime() + TOKEN_TTL_MS["login_mfa_email"]),
      });
      await mailer.sendTwoStepCode(user.email, user.displayName, code);
      await record("auth.mfa.email_code", ctx, "success", user.id);
      return { sentTo: maskEmail(user.email) };
    },

    /**
     * Checks the password for a "confirm it's you" step or a sensitive change. Wrong guesses count towards the
     * same lock-out as sign-in, so a stolen session cannot be used to guess the password offline of the limiter.
     */
    async confirmPassword(user: User, password: string, ctx: RequestContext): Promise<boolean> {
      if (!hasPassword(user)) return false;
      if (user.lockedUntil !== undefined && user.lockedUntil > now()) return false;
      if (await hasher.verify(password, user.passwordHash)) {
        if (user.failedLogins > 0) await users.clearLoginState(user.id);
        return true;
      }
      const failures = await users.incrementFailedLogins(user.id);
      if (failures >= LOCK_AFTER_FAILURES) {
        const wait = Math.min(LOCK_BASE_MS * 2 ** (failures - LOCK_AFTER_FAILURES), LOCK_MAX_MS);
        await users.lockUntil(user.id, new Date(now().getTime() + wait));
      }
      await record("auth.login.failure", ctx, "failure", user.id, { reason: "reauth" });
      return false;
    },

    /** Returns null for any unusable session. Rotates old session ids and detects reuse of rotated ones. */
    async authenticate(token: string, ctx: RequestContext): Promise<AuthenticatedSession | null> {
      const session = await sessions.findByTokenHash(hashToken(token));
      if (session === null) return null;
      const at = now();
      if (session.expiresAt <= at || session.absoluteExpiresAt <= at) {
        await sessions.revokeFamily(session.family);
        return null;
      }

      if (session.rotatedAt !== undefined) {
        if (at.getTime() - session.rotatedAt.getTime() > SESSION_POLICY.reuseGraceMs) {
          // A replaced id is back: assume theft and kill the whole family.
          await sessions.revokeFamily(session.family);
          await record("auth.session.reuse_detected", ctx, "failure", session.userId);
          return null;
        }
      }

      const user = await users.findById(session.userId);
      if (user === null || !isActive(user)) {
        await sessions.revokeFamily(session.family);
        return null;
      }
      if (session.rotatedAt !== undefined)
        return {
          user,
          sessionFamily: session.family,
          mfaVerifiedAt: session.mfaVerifiedAt,
          reauthAt: session.reauthAt,
        };

      const policy = policyFor(user);
      if (at.getTime() - session.createdAt.getTime() >= SESSION_POLICY.rotateAfterMs) {
        await sessions.markRotated(session.id, at);
        const next = await startSession(
          user,
          ctx,
          session.family,
          new Date(session.absoluteExpiresAt.getTime() - policy.absoluteMs),
          session.mfaVerifiedAt,
          session.reauthAt,
        );
        return {
          user,
          sessionFamily: session.family,
          rotated: next,
          mfaVerifiedAt: session.mfaVerifiedAt,
          reauthAt: session.reauthAt,
        };
      }

      const newExpiry = new Date(
        Math.min(at.getTime() + policy.idleMs, session.absoluteExpiresAt.getTime()),
      );
      await sessions.touch(session.id, at, newExpiry);
      return {
        user,
        sessionFamily: session.family,
        mfaVerifiedAt: session.mfaVerifiedAt,
        reauthAt: session.reauthAt,
      };
    },

    async logout(token: string, userId: string, ctx: RequestContext): Promise<void> {
      const session = await sessions.findByTokenHash(hashToken(token));
      if (session !== null && session.userId === userId)
        await sessions.revokeFamily(session.family);
      await record("auth.logout", ctx, "success", userId);
    },

    /** Always succeeds from the caller's point of view. */
    async requestPasswordReset(email: string, ctx: RequestContext): Promise<void> {
      const user = await users.findByEmail(email);
      // Over the budget nothing is sent and nothing is said: the answer must not reveal the account.
      if (user !== null && isActive(user) && (await mayMail("reset", email))) {
        await mailer.sendPasswordReset(user.email, await issueToken(user.id, "reset_password"));
      }
      await record("auth.password_reset.request", ctx, "success", user?.id);
    },

    async resetPassword(token: string, password: string, ctx: RequestContext): Promise<void> {
      const tokenHash = hashToken(token);
      const peeked = await tokens.peek("reset_password", tokenHash, now());
      if (peeked === null) throw invalidToken();
      const user = await users.findById(peeked);
      if (user === null || user.deletedAt !== undefined) throw invalidToken();
      // Validate before spending the single-use token, so a weak password does not burn the link.
      const problem = checkPassword(password, { email: user.email, displayName: user.displayName });
      if (problem !== undefined) {
        throw new AppError(400, "VALIDATION_ERROR", "Some fields are invalid.", [
          { path: "password", message: problem },
        ]);
      }
      if (await breach.isBreached(password)) throw breachedPassword();
      const userId = await tokens.consume("reset_password", tokenHash, now());
      if (userId === null) throw invalidToken();
      await users.setPasswordHash(userId, await hasher.hash(password));
      await users.clearLoginState(userId);
      await sessions.revokeAllForUser(userId);
      await record("auth.password_reset.complete", ctx, "success", userId);
      await mailer.sendSecurityNotice(user.email, user.displayName, "password_reset");
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
