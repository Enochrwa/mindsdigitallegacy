import { Router } from "express";
import { AppError, getRequestId } from "../../core/errors.js";
import type { SessionCookieConfig } from "../../core/http/cookies.js";
import { clearSessionCookie } from "../../core/http/cookies.js";
import type { RequestHandler } from "express";
import type { PasswordHasher } from "../../core/security/password.js";
import { ipPrefix } from "../../core/security/tokens.js";
import type { AuditLog } from "../audit/audit.js";
import { authLocals, requireAuth } from "../auth/auth.middleware.js";
import { z } from "zod";
import { consentUpdateSchema, deleteAccountSchema } from "../auth/auth.schema.js";
import type { AccountService } from "../auth/account.service.js";
import type { AuthService } from "../auth/auth.service.js";
import { contextOf } from "../auth/auth.middleware.js";
import { authorize } from "../auth/policy.js";
import type { SessionRepository } from "../sessions/sessions.types.js";
import { profilePatchSchema, visibility } from "./profile.rules.js";
import { createSecurityRouter } from "./security.routes.js";
import type { UserRepository } from "./users.repository.js";
import { SHAREABLE_FIELDS, hasPassword } from "./users.types.js";
import type { User } from "./users.types.js";

const privacySchema = z.strictObject({
  visibility: visibility.optional(),
  discoverable: z.boolean().optional(),
  showOnlineStatus: z.boolean().optional(),
  show: z
    .strictObject(Object.fromEntries(SHAREABLE_FIELDS.map((f) => [f, z.boolean().optional()])))
    .optional(),
});
const notificationsSchema = z
  .strictObject({
    email: z.boolean().optional(),
    inApp: z.boolean().optional(),
    push: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, "Nothing to change.");

interface Deps {
  auth: AuthService;
  account: AccountService;
  /** Stricter limit for routes that take a password or a code. */
  sensitiveLimiter: RequestHandler;
  /** Disconnects every connected sign-in account (Google, GitHub and the others) when an account is closed. */
  revokeSignInMethods?: (userId: string) => Promise<void>;
  /** Days between closing an account and its permanent removal, shown to the person before they confirm. */
  purgeGraceDays: number;
  users: UserRepository;
  sessions: SessionRepository;
  audit: AuditLog;
  hasher: PasswordHasher;
  cookie: SessionCookieConfig;
  /** Adds learning data to the self-service export. */
  exportLearning?: (userId: string) => Promise<unknown>;
  /** Adds internship applications and placements (the applicant's own view) to the export. */
  exportInternships?: (userId: string) => Promise<unknown>;
  /** The person's own feedback messages (Sprint 7). */
  exportFeedback?: (userId: string) => Promise<unknown>;
  /** Groups the person joined through an organisation, and whether they share progress with it (Sprint 9). */
  exportOrganisations?: (userId: string) => Promise<unknown>;
  /** Adds the linked sign-in providers (which ones, and the email each showed). */
  exportSignInMethods?: (userId: string) => Promise<unknown>;
  /** Adds the reusable internship profile, saved internships, alert and unsent drafts. */
  exportInternshipExtras?: (userId: string) => Promise<unknown>;
  now?: () => Date;
}

/**
 * The person's OWN view of their account. Explicit allow-list: new model fields are never exposed by accident.
 * Other people's view of a profile is built separately (profiles.routes.ts) and shows far less.
 */
export function profileOf(user: User) {
  return {
    email: user.email,
    displayName: user.displayName,
    username: user.username ?? null,
    roles: user.roles,
    ageBracket: user.ageBracket,
    emailVerified: user.emailVerifiedAt !== undefined,
    /** A change waiting for the new mailbox to confirm it. */
    pendingEmail: user.pendingEmail === undefined ? null : user.pendingEmail.email,
    hasPassword: hasPassword(user),
    mfaEnabled: user.totp?.enabledAt !== undefined,
    guardianConsentRecorded: user.guardian?.consentAt !== undefined,
    phone: user.phone ?? null,
    country: user.country ?? null,
    language: user.language,
    timeZone: user.timeZone,
    city: user.city ?? null,
    organization: user.organization ?? null,
    bio: user.bio ?? null,
    skills: user.skills,
    interests: user.interests,
    skillLevel: user.skillLevel ?? null,
    learningGoal: user.learningGoal ?? null,
    categories: user.categories,
    privacy: user.privacy,
    notifications: user.notifications,
    /** Changes whenever the photo does, so the browser fetches the new one. */
    avatarVersion: user.avatar === undefined ? null : user.avatar.updatedAt.getTime(),
    /** False for accounts made before these details were collected: the account page asks for them. */
    profileComplete:
      user.username !== undefined && user.country !== undefined && user.categories.length > 0,
    consents: user.consents.map((c) => ({
      type: c.type,
      noticeVersion: c.noticeVersion,
      at: c.at,
      withdrawnAt: c.withdrawnAt ?? null,
    })),
  };
}

export function createUsersRouter({
  auth,
  account,
  sensitiveLimiter,
  revokeSignInMethods,
  purgeGraceDays,
  users,
  sessions,
  audit,
  hasher,
  cookie,
  exportLearning,
  exportInternships,
  exportFeedback,
  exportOrganisations,
  exportSignInMethods,
  exportInternshipExtras,
  now = () => new Date(),
}: Deps): Router {
  const router = Router();
  router.use(requireAuth(auth, cookie));

  const guard = (user: User, action: Parameters<typeof authorize>[1]): void => {
    if (!authorize(user, action, { ownerId: user.id })) {
      throw new AppError(403, "FORBIDDEN", "You are not allowed to do that.");
    }
  };
  const log = (
    res: Parameters<typeof getRequestId>[0],
    req: { ip?: string | undefined },
    user: User,
    action: "user.consent.update" | "user.export" | "user.delete",
    meta?: { consentType?: string; granted?: boolean; reason?: string },
  ) =>
    audit.append({
      at: now(),
      actorId: user.id,
      action,
      requestId: getRequestId(res),
      ipPrefix: ipPrefix(req.ip),
      outcome: "success",
      meta,
    });

  router.get("/me", (_req, res) => {
    const { user } = authLocals(res);
    guard(user, "profile:read");
    res.json({ user: profileOf(user) });
  });

  /** Personal Information page: name, username, phone, country, language, time zone, organisation, bio... */
  router.patch("/me", async (req, res) => {
    const { user } = authLocals(res);
    guard(user, "profile:update");
    const saved = await account.updateProfile(
      user,
      profilePatchSchema.parse(req.body),
      contextOf(req, getRequestId(res)),
    );
    res.json({ user: profileOf(saved) });
  });

  router.put("/me/privacy", async (req, res) => {
    const { user } = authLocals(res);
    guard(user, "profile:update");
    const privacy = await account.updatePrivacy(
      user,
      privacySchema.parse(req.body),
      contextOf(req, getRequestId(res)),
    );
    res.json({ privacy });
  });

  /** Security alerts are always on and are not a setting. */
  router.put("/me/notifications", async (req, res) => {
    const { user } = authLocals(res);
    guard(user, "profile:update");
    const notifications = await account.updateNotifications(
      user,
      notificationsSchema.parse(req.body),
      contextOf(req, getRequestId(res)),
    );
    res.json({ notifications });
  });

  /** What closing an account does, shown before the person confirms. */
  router.get("/me/deletion-info", (_req, res) => {
    res.json({
      graceDays: purgeGraceDays,
      removed: [
        "Your profile, photo and contact details",
        "Your course progress and enrolments",
        "Your internship applications and placements",
        "Your connected sign-in accounts (Google, GitHub and others)",
        "Your invitation codes",
      ],
      kept: [
        "A security log of account events (without your name), kept to investigate abuse and meet legal duties",
        "Records we must keep for financial, legal or contractual reasons, if any apply to you",
        "Backups, which age out on their normal schedule",
      ],
    });
  });

  router.use("/me", createSecurityRouter({ account, cookie, sensitiveLimiter, now }));

  /** Marketing consent is separate from service consent and off by default (LLD section 3). */
  router.put("/me/consents/marketing", async (req, res) => {
    const { user } = authLocals(res);
    guard(user, "profile:update");
    const input = consentUpdateSchema.parse(req.body);
    await users.setConsent(user.id, "marketing", input.privacyNoticeVersion, now(), input.granted);
    await log(res, req, user, "user.consent.update", {
      consentType: "marketing",
      granted: input.granted,
    });
    res.status(204).end();
  });

  /** Self-service export (Law 058/2021 access right). Own data only; no password hash or internals. */
  router.get("/me/export", async (req, res) => {
    const { user } = authLocals(res);
    guard(user, "profile:export");
    await log(res, req, user, "user.export");
    res.json({
      exportedAt: now().toISOString(),
      account: { ...profileOf(user), createdAt: user.createdAt },
      learning: exportLearning === undefined ? undefined : await exportLearning(user.id),
      internships: exportInternships === undefined ? undefined : await exportInternships(user.id),
      feedback: exportFeedback === undefined ? undefined : await exportFeedback(user.id),
      organisations:
        exportOrganisations === undefined ? undefined : await exportOrganisations(user.id),
      internshipExtras:
        exportInternshipExtras === undefined ? undefined : await exportInternshipExtras(user.id),
      signInMethods:
        exportSignInMethods === undefined ? undefined : await exportSignInMethods(user.id),
    });
  });

  /**
   * Account deletion needs the password again (a stolen session alone must not be enough). The account
   * is marked deleted and every session is revoked; a purge job removes the data after the grace period.
   */
  router.delete("/me", async (req, res) => {
    const { user } = authLocals(res);
    guard(user, "profile:delete");
    const input = deleteAccountSchema.parse(req.body);
    if (hasPassword(user)) {
      if (
        input.password === undefined ||
        !(await hasher.verify(input.password, user.passwordHash))
      ) {
        throw new AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
      }
    } else if (input.confirmEmail?.toLowerCase() !== user.email.toLowerCase()) {
      // No password to check: the signed-in session plus the typed address is the confirmation.
      throw new AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect.");
    }
    await account.closed(user);
    await users.softDelete(user.id, now());
    await sessions.revokeAllForUser(user.id);
    // Disconnect every provider too, so no provider can sign anyone back in to a closed account.
    await revokeSignInMethods?.(user.id);
    await log(res, req, user, "user.delete");
    clearSessionCookie(res, cookie);
    res.status(204).end();
  });

  return router;
}
