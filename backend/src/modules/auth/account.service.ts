import { AppError } from "../../core/errors.js";
import type { BreachChecker } from "../../core/security/breach.js";
import type { PasswordHasher } from "../../core/security/password.js";
import { checkPassword } from "../../core/security/passwordPolicy.js";
import { generateToken, hashToken, ipPrefix } from "../../core/security/tokens.js";
import {
  generateRecoveryCodes,
  generateSecret,
  hashRecoveryCode,
  otpauthUri,
  parseSecondFactorCode,
  verifyTotp,
} from "../admin/totp.js";
import type { SecretBox } from "../admin/totp.js";
import type { AuditAction, AuditLog, AuditMeta } from "../audit/audit.js";
import type { SessionRepository } from "../sessions/sessions.types.js";
import { username as usernameRule } from "../users/profile.rules.js";
import type { ProfilePatch } from "../users/profile.rules.js";
import type { UserRepository } from "../users/users.repository.js";
import { DuplicateEmailError, DuplicateUsernameError, hasPassword } from "../users/users.types.js";
import type {
  NotificationPrefs,
  PrivacySettings,
  ShareableField,
  User,
} from "../users/users.types.js";
import type { AuthService, RequestContext } from "./auth.service.js";
import { checkSecondFactor, secondFactorError } from "./mfa.js";
import type { Mailer, SecurityNotice } from "./mailer.js";
import { isStaff } from "./permissions.js";

const DAY = 24 * 60 * 60 * 1000;

/** What a person sees in their own "security activity". Anything not listed here is never shown to them. */
const ACTIVITY: Partial<Record<AuditAction, string>> = {
  "auth.login.success": "Signed in",
  "auth.login.failure": "Failed sign-in attempt",
  "auth.oauth.login": "Signed in with a connected account",
  "auth.oauth.link": "Connected a sign-in method",
  "auth.oauth.unlink": "Disconnected a sign-in method",
  "auth.password_reset.request": "Password reset requested",
  "auth.password_reset.complete": "Password reset",
  "auth.password_change": "Password changed",
  "auth.email_change.request": "Email change requested",
  "auth.email_change.complete": "Email changed",
  "auth.mfa.enable": "Two-step verification turned on",
  "auth.mfa.disable": "Two-step verification turned off",
  "auth.mfa.recovery_codes": "Recovery codes renewed",
  "auth.mfa.login": "Signed in with two-step verification",
  "auth.mfa.failure": "Failed two-step verification code",
  "auth.mfa.email_code": "Sign-in code sent by email",
  "auth.session.revoke": "Signed out a device",
  "auth.session.revoke_all": "Signed out of devices",
  "auth.session.reuse_detected": "A signed-out session was reused and all devices were signed out",
  "user.deactivate": "Account deactivated",
  "user.reactivate": "Account reactivated",
  "user.export": "Downloaded a copy of your data",
};
const ACTIVITY_ACTIONS = Object.keys(ACTIVITY);

export interface AccountDeps {
  users: UserRepository;
  sessions: SessionRepository;
  audit: AuditLog;
  mailer: Mailer;
  hasher: PasswordHasher;
  breach: BreachChecker;
  auth: Pick<AuthService, "confirmPassword">;
  secretBox: SecretBox;
  now?: () => Date;
}

export interface SessionView {
  id: string;
  device: string;
  /** Country the network appears to be in, when the host tells us. */
  place: string | null;
  /** Coarse network address (the first three parts), never the full IP. */
  network: string;
  signedInAt: string;
  lastActiveAt: string;
  current: boolean;
}

/** a***@example.rw: enough for the owner to recognise it, not enough to give it away in an alert. */
export function maskEmail(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  return `${local.slice(0, 1)}***@${domain}`;
}

const invalidCredentials = (): AppError =>
  new AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");

export function createAccountService(deps: AccountDeps) {
  const { users, sessions, audit, mailer, hasher, breach, auth, secretBox } = deps;
  const now = deps.now ?? ((): Date => new Date());

  async function record(
    action: AuditAction,
    ctx: RequestContext,
    outcome: "success" | "failure",
    actorId: string,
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

  const notify = (user: User, kind: SecurityNotice, detail?: string): Promise<void> =>
    mailer.sendSecurityNotice(user.email, user.displayName, kind, detail);

  const validation = (path: string, message: string): AppError =>
    new AppError(400, "VALIDATION_ERROR", "Some fields are invalid.", [{ path, message }]);

  const sessionId = (family: string): string => hashToken(family).slice(0, 24);

  return {
    // ------------------------------------------------------------------ usernames
    async usernameStatus(raw: unknown): Promise<{ available: boolean; reason?: string }> {
      const parsed = usernameRule.safeParse(typeof raw === "string" ? raw : "");
      if (!parsed.success) {
        return { available: false, reason: parsed.error.issues[0]?.message ?? "Not valid." };
      }
      const taken = (await users.findByUsername(parsed.data)) !== null;
      return taken
        ? { available: false, reason: "That username is not available." }
        : { available: true };
    },

    // ------------------------------------------------------------ personal information
    async updateProfile(user: User, patch: ProfilePatch, ctx: RequestContext): Promise<User> {
      // An empty box means "remove it".
      const update: ProfilePatch = { ...patch };
      for (const key of ["phone", "city", "organization", "bio", "learningGoal"] as const) {
        if (update[key] === "") update[key] = null;
      }
      if (update.username === user.username) delete update.username;
      if (Object.keys(update).length === 0) return user;
      let saved: User;
      try {
        saved = await users.updateProfile(user.id, update);
      } catch (err) {
        if (err instanceof DuplicateUsernameError) {
          throw new AppError(409, "USERNAME_TAKEN", "That username is not available.", [
            { path: "username", message: "That username is not available. Try another." },
          ]);
        }
        throw err;
      }
      // Field names only: what changed, never the new values.
      await record("user.profile.update", ctx, "success", user.id, {
        detail: Object.keys(update).join(", "),
      });
      return saved;
    },

    async updatePrivacy(
      user: User,
      change: Partial<Omit<PrivacySettings, "show">> & {
        show?: Partial<Record<ShareableField, boolean>> | undefined;
      },
      ctx: RequestContext,
    ): Promise<PrivacySettings> {
      const next: PrivacySettings = {
        visibility: change.visibility ?? user.privacy.visibility,
        discoverable: change.discoverable ?? user.privacy.discoverable,
        showOnlineStatus: change.showOnlineStatus ?? user.privacy.showOnlineStatus,
        show: { ...user.privacy.show, ...(change.show ?? {}) },
      };
      // Younger learners keep a private profile with no public contact details. Not a lock-out: the
      // rest of the account works as usual. Guardian-led changes can be added when there is a need.
      if (user.ageBracket === "under_16") {
        next.visibility = "private";
        next.show.email = false;
        next.show.phone = false;
      }
      if (next.visibility === "private") next.discoverable = false;
      await users.setPrivacy(user.id, next);
      await record("user.privacy.update", ctx, "success", user.id);
      return next;
    },

    async updateNotifications(
      user: User,
      change: Partial<NotificationPrefs>,
      ctx: RequestContext,
    ): Promise<NotificationPrefs> {
      const next = { ...user.notifications, ...change };
      await users.setNotifications(user.id, next);
      await record("user.notifications.update", ctx, "success", user.id);
      return next;
    },

    // ------------------------------------------------------- confirm it's you
    /**
     * The "confirm it's you" step. A password account proves it with the password; one without a password
     * but with two-step verification uses a code. Anyone else simply signs in again (a fresh sign-in counts).
     */
    async reauthenticate(
      user: User,
      family: string,
      proof: { password?: string | undefined; code?: string | undefined },
      ctx: RequestContext,
    ): Promise<void> {
      let ok: boolean;
      if (hasPassword(user)) {
        ok =
          proof.password !== undefined && (await auth.confirmPassword(user, proof.password, ctx));
      } else if (user.totp?.enabledAt !== undefined) {
        ok =
          proof.code !== undefined &&
          (await checkSecondFactor({ users, secretBox, now }, user, proof.code)).ok;
      } else {
        throw new AppError(
          409,
          "REAUTH_BY_SIGN_IN",
          "Sign in again with your connected account to confirm it is you.",
        );
      }
      if (!ok) throw invalidCredentials();
      await sessions.setReauth(family, now());
      await record("auth.reauth", ctx, "success", user.id);
    },

    // ----------------------------------------------------------------- password
    /**
     * Change the password, or add one to an account that signed up with a provider such as Google or GitHub. A password account
     * must send its current password; an account without one relies on the route's recent-sign-in check.
     * Every other device is signed out, and the owner is told by email.
     */
    async changePassword(
      user: User,
      family: string,
      input: { currentPassword?: string | undefined; newPassword: string },
      ctx: RequestContext,
    ): Promise<void> {
      const adding = !hasPassword(user);
      if (!adding) {
        if (
          input.currentPassword === undefined ||
          !(await auth.confirmPassword(user, input.currentPassword, ctx))
        ) {
          throw invalidCredentials();
        }
        if (await hasher.verify(input.newPassword, user.passwordHash)) {
          throw validation("newPassword", "Choose a password you have not used here before.");
        }
      }
      const problem = checkPassword(input.newPassword, {
        email: user.email,
        displayName: user.displayName,
      });
      if (problem !== undefined) throw validation("newPassword", problem);
      if (await breach.isBreached(input.newPassword)) {
        throw validation(
          "newPassword",
          "This password has appeared in a data breach. Choose a different one.",
        );
      }
      await users.setPasswordHash(user.id, await hasher.hash(input.newPassword));
      await sessions.revokeAllForUser(user.id, family);
      await record("auth.password_change", ctx, "success", user.id, {
        detail: adding ? "added" : "changed",
      });
      await notify(user, adding ? "password_added" : "password_changed");
    },

    // -------------------------------------------------------------------- email
    /**
     * Starts an email change. The new address must confirm through a link sent to it, and the CURRENT address is
     * told straight away, so a hijacked session cannot quietly move the account. If the new address already
     * has an account, the answer is the same and that owner gets the usual "already registered" mail.
     */
    async requestEmailChange(user: User, newEmail: string, ctx: RequestContext): Promise<void> {
      if (newEmail === user.email) {
        throw validation("newEmail", "That is already your email address.");
      }
      if ((await users.findByEmail(newEmail)) !== null) {
        await mailer.sendExistingAccountNotice(newEmail);
        await record("auth.email_change.request", ctx, "failure", user.id, {
          reason: "email_exists",
        });
        return;
      }
      const token = generateToken();
      await users.setPendingEmail(user.id, {
        email: newEmail,
        tokenHash: hashToken(token),
        expiresAt: new Date(now().getTime() + DAY),
      });
      await mailer.sendEmailChangeVerification(newEmail, token);
      await notify(user, "email_change_requested", maskEmail(newEmail));
      await record("auth.email_change.request", ctx, "success", user.id);
    },

    async cancelEmailChange(user: User): Promise<void> {
      if (user.pendingEmail !== undefined) await users.setPendingEmail(user.id, undefined);
    },

    async confirmEmailChange(token: string, ctx: RequestContext): Promise<void> {
      let applied;
      try {
        applied = await users.applyPendingEmail(hashToken(token), now());
      } catch (err) {
        if (err instanceof DuplicateEmailError) {
          throw new AppError(400, "INVALID_TOKEN", "This link is invalid or has expired.");
        }
        throw err;
      }
      if (applied === null) {
        throw new AppError(400, "INVALID_TOKEN", "This link is invalid or has expired.");
      }
      const { user, previousEmail } = applied;
      await record("auth.email_change.complete", ctx, "success", user.id);
      // Tell the OLD address what happened; that is the mailbox a rightful owner still watches.
      await mailer.sendSecurityNotice(
        previousEmail,
        user.displayName,
        "email_changed",
        maskEmail(user.email),
      );
    },

    // ----------------------------------------------------------------- sessions
    async listSessions(user: User, currentFamily: string): Promise<SessionView[]> {
      const rows = await sessions.listActiveForUser(user.id, now());
      return rows.map((s) => ({
        id: sessionId(s.family),
        device: s.userAgentSummary === "" ? "Unknown device" : s.userAgentSummary,
        place: s.place ?? null,
        network: s.ipPrefix,
        signedInAt: s.createdAt.toISOString(),
        lastActiveAt: s.lastUsedAt.toISOString(),
        current: s.family === currentFamily,
      }));
    },

    /** Signs out one device. Returns whether it was the one in use, so the caller can clear the cookie. */
    async revokeSession(
      user: User,
      id: string,
      currentFamily: string,
      ctx: RequestContext,
    ): Promise<{ wasCurrent: boolean }> {
      const rows = await sessions.listActiveForUser(user.id, now());
      const hit = rows.find((s) => sessionId(s.family) === id);
      if (hit === undefined) throw new AppError(404, "NOT_FOUND", "Resource not found.");
      await sessions.revokeFamily(hit.family);
      await record("auth.session.revoke", ctx, "success", user.id);
      return { wasCurrent: hit.family === currentFamily };
    },

    /** `keepCurrent: true` signs out every OTHER device; false signs out everywhere, this one included. */
    async signOutDevices(
      user: User,
      currentFamily: string,
      keepCurrent: boolean,
      ctx: RequestContext,
    ): Promise<void> {
      await sessions.revokeAllForUser(user.id, keepCurrent ? currentFamily : undefined);
      await record("auth.session.revoke_all", ctx, "success", user.id, {
        detail: keepCurrent ? "other devices" : "everywhere",
      });
      await notify(user, "signed_out_everywhere");
    },

    // ----------------------------------------------------------- activity feed
    async activity(user: User, page: number, pageSize: number) {
      const [events, failures] = await Promise.all([
        audit.list({ actorId: user.id, actions: ACTIVITY_ACTIONS, page, pageSize }),
        audit.list({
          actorId: user.id,
          action: "auth.login.failure",
          outcome: "failure",
          from: new Date(now().getTime() - DAY),
          page: 1,
          pageSize: 1,
        }),
      ]);
      return {
        total: events.total,
        page,
        pageSize,
        failedSignInsLast24h: failures.total,
        items: events.items.map((e) => ({
          id: e.id,
          at: e.at.toISOString(),
          title: ACTIVITY[e.action] ?? "Account activity",
          outcome: e.outcome,
          network: e.ipPrefix,
        })),
      };
    },

    // ------------------------------------------------------ two-step verification
    mfaStatus(user: User) {
      return {
        enabled: user.totp?.enabledAt !== undefined,
        recoveryCodesLeft: user.totp?.enabledAt === undefined ? 0 : user.totp.recoveryHashes.length,
        /** Staff accounts must keep it on. */
        required: isStaff(user.roles),
        /**
         * The ways a person can pass the second step at sign-in. The authenticator app is set up here; recovery
         * codes come with it; the emailed code needs nothing extra but is only offered to non-staff accounts.
         */
        methods: [
          { id: "app", label: "Authenticator app", available: user.totp?.enabledAt !== undefined },
          {
            id: "recovery",
            label: "Recovery codes",
            available: user.totp?.enabledAt !== undefined && user.totp.recoveryHashes.length > 0,
          },
          {
            id: "email",
            label: "Code sent to your email",
            available: user.totp?.enabledAt !== undefined && !isStaff(user.roles),
          },
        ],
      };
    },

    async mfaBegin(user: User): Promise<{ secret: string; otpauthUri: string }> {
      if (user.totp?.enabledAt !== undefined) {
        throw new AppError(409, "CONFLICT", "Two-step verification is already on.");
      }
      const secret = generateSecret();
      await users.setTotp(user.id, { secretEnc: secretBox.seal(secret), recoveryHashes: [] });
      return { secret, otpauthUri: otpauthUri(secret, user.email) };
    },

    /** Confirms the first code, switches the factor on and returns the recovery codes once. */
    async mfaEnable(
      user: User,
      family: string,
      code: string,
      ctx: RequestContext,
    ): Promise<string[]> {
      const totp = user.totp;
      if (totp === undefined || totp.enabledAt !== undefined) {
        throw new AppError(409, "CONFLICT", "Start the setup first.");
      }
      const typed = parseSecondFactorCode(code);
      const step =
        typed.kind === "totp"
          ? verifyTotp(secretBox.open(totp.secretEnc), typed.code, now())
          : null;
      if (step === null) {
        throw new AppError(
          400,
          "INVALID_CODE",
          "That code is not right. Check the time on your phone and try again.",
        );
      }
      const recovery = generateRecoveryCodes();
      await users.setTotp(user.id, {
        secretEnc: totp.secretEnc,
        enabledAt: now(),
        recoveryHashes: recovery.map(hashRecoveryCode),
        lastStep: step,
      });
      await sessions.setMfaVerified(family, now());
      await record("auth.mfa.enable", ctx, "success", user.id);
      await notify(user, "mfa_enabled");
      return recovery;
    },

    async mfaDisable(user: User, code: string, ctx: RequestContext): Promise<void> {
      if (isStaff(user.roles)) {
        throw new AppError(
          403,
          "MFA_REQUIRED_FOR_STAFF",
          "Staff accounts must keep two-step verification on.",
        );
      }
      if (user.totp?.enabledAt === undefined) {
        throw new AppError(409, "CONFLICT", "Two-step verification is not on.");
      }
      const result = await checkSecondFactor({ users, secretBox, now }, user, code);
      if (!result.ok) {
        await record("auth.mfa.failure", ctx, "failure", user.id, { reason: "disable" });
        throw secondFactorError(result);
      }
      await users.setTotp(user.id, undefined);
      await record("auth.mfa.disable", ctx, "success", user.id);
      await notify(user, "mfa_disabled");
    },

    async mfaNewRecoveryCodes(user: User, code: string, ctx: RequestContext): Promise<string[]> {
      if (user.totp?.enabledAt === undefined) {
        throw new AppError(409, "CONFLICT", "Two-step verification is not on.");
      }
      const result = await checkSecondFactor({ users, secretBox, now }, user, code);
      if (!result.ok) {
        await record("auth.mfa.failure", ctx, "failure", user.id, { reason: "recovery_codes" });
        throw secondFactorError(result);
      }
      // Re-read: checking the code may have updated the replay marker or used up a recovery code.
      const fresh = (await users.findById(user.id)) ?? user;
      const totp = fresh.totp;
      if (totp === undefined)
        throw new AppError(409, "CONFLICT", "Two-step verification is not on.");
      const recovery = generateRecoveryCodes();
      await users.setTotp(user.id, { ...totp, recoveryHashes: recovery.map(hashRecoveryCode) });
      await record("auth.mfa.recovery_codes", ctx, "success", user.id);
      await notify(user, "recovery_codes_renewed");
      return recovery;
    },

    /** Tells the owner their account was closed. Sent just before the account is removed from sight. */
    async closed(user: User): Promise<void> {
      await notify(user, "account_deleted");
    },

    // ------------------------------------------------------------ deactivation
    /** Hides the profile and signs every device out. Signing in again switches the account back on. */
    async deactivate(user: User, ctx: RequestContext): Promise<void> {
      await users.setDeactivated(user.id, now());
      await sessions.revokeAllForUser(user.id);
      await record("user.deactivate", ctx, "success", user.id);
      await notify(user, "account_paused");
    },
  };
}

export type AccountService = ReturnType<typeof createAccountService>;
