import { Router } from "express";
import type { RequestHandler } from "express";
import { z } from "zod";
import { getRequestId } from "../../core/errors.js";
import { clearSessionCookie } from "../../core/http/cookies.js";
import type { SessionCookieConfig } from "../../core/http/cookies.js";
import { authLocals, contextOf, requireRecentAuth } from "../auth/auth.middleware.js";
import { email, password } from "../auth/auth.schema.js";
import type { AccountService } from "../auth/account.service.js";

const proofSchema = z.strictObject({
  password: z.string().min(1).max(256).optional(),
  code: z.string().trim().min(6).max(14).optional(),
});
const passwordChangeSchema = z.strictObject({
  currentPassword: z.string().min(1).max(256).optional(),
  newPassword: password,
});
const emailChangeSchema = z.strictObject({ newEmail: email });
const codeSchema = z.strictObject({ code: z.string().trim().min(6).max(14) });
const activityQuery = z.object({
  page: z.coerce.number().int().min(1).max(500).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
const signOutSchema = z.strictObject({ keepCurrent: z.boolean().default(false) });

interface Deps {
  account: AccountService;
  cookie: SessionCookieConfig;
  /** Stricter limit for the routes that take a password or a code. */
  sensitiveLimiter: RequestHandler;
  now: () => Date;
}

/**
 * The Account & Security Center, mounted under /users/me (the caller has already required a session).
 * Routes that change how someone signs in or recovers an account need a recent sign-in or "confirm it's you"
 * step first: REAUTH_REQUIRED tells the web app to ask.
 */
export function createSecurityRouter({ account, cookie, sensitiveLimiter, now }: Deps): Router {
  const router = Router();
  const ctx = (req: Parameters<typeof contextOf>[0], res: Parameters<typeof getRequestId>[0]) =>
    contextOf(req, getRequestId(res));
  const recent = (res: Parameters<typeof authLocals>[0]) => {
    const locals = authLocals(res);
    requireRecentAuth(locals, now());
    return locals;
  };

  // ---- confirm it's you
  router.post("/reauth", sensitiveLimiter, async (req, res) => {
    const { user, sessionFamily } = authLocals(res);
    await account.reauthenticate(user, sessionFamily, proofSchema.parse(req.body), ctx(req, res));
    res.status(204).end();
  });

  // ---- password
  router.post("/password", sensitiveLimiter, async (req, res) => {
    const { user, sessionFamily } = authLocals(res);
    const input = passwordChangeSchema.parse(req.body);
    // An account that already has a password proves it with the current one; one that has none (it signed up
    // with a provider such as Google or GitHub) must have signed in or confirmed within the last few minutes.
    if (user.passwordHash === "") recent(res);
    await account.changePassword(user, sessionFamily, input, ctx(req, res));
    res.status(204).end();
  });

  // ---- email
  router.post("/email", sensitiveLimiter, async (req, res) => {
    const { user } = recent(res);
    const { newEmail } = emailChangeSchema.parse(req.body);
    await account.requestEmailChange(user, newEmail, ctx(req, res));
    // Same answer whether or not the address is already in use.
    res.status(202).json({ status: "check_your_new_inbox" });
  });
  router.delete("/email", async (_req, res) => {
    await account.cancelEmailChange(authLocals(res).user);
    res.status(204).end();
  });

  // ---- devices
  router.get("/sessions", async (_req, res) => {
    const { user, sessionFamily } = authLocals(res);
    res.json({ sessions: await account.listSessions(user, sessionFamily) });
  });
  router.post("/sessions/sign-out", async (req, res) => {
    const { user, sessionFamily } = authLocals(res);
    const { keepCurrent } = signOutSchema.parse(req.body);
    await account.signOutDevices(user, sessionFamily, keepCurrent, ctx(req, res));
    if (!keepCurrent) clearSessionCookie(res, cookie);
    res.status(204).end();
  });
  router.delete("/sessions/:id", async (req, res) => {
    const { user, sessionFamily } = authLocals(res);
    const id = z
      .string()
      .regex(/^[0-9a-f]{24}$/)
      .parse(req.params["id"]);
    const result = await account.revokeSession(user, id, sessionFamily, ctx(req, res));
    if (result.wasCurrent) clearSessionCookie(res, cookie);
    res.status(204).end();
  });

  // ---- security activity
  router.get("/security-activity", async (req, res) => {
    const { user } = authLocals(res);
    const { page, pageSize } = activityQuery.parse(req.query);
    res.json(await account.activity(user, page, pageSize));
  });

  // ---- two-step verification
  router.get("/mfa", (_req, res) => {
    res.json(account.mfaStatus(authLocals(res).user));
  });
  router.post("/mfa/setup", sensitiveLimiter, async (_req, res) => {
    const { user } = recent(res);
    res.json(await account.mfaBegin(user));
  });
  router.post("/mfa/enable", sensitiveLimiter, async (req, res) => {
    const { user, sessionFamily } = recent(res);
    const { code } = codeSchema.parse(req.body);
    res.json({ recoveryCodes: await account.mfaEnable(user, sessionFamily, code, ctx(req, res)) });
  });
  router.post("/mfa/disable", sensitiveLimiter, async (req, res) => {
    const { user } = recent(res);
    await account.mfaDisable(user, codeSchema.parse(req.body).code, ctx(req, res));
    res.status(204).end();
  });
  router.post("/mfa/recovery-codes", sensitiveLimiter, async (req, res) => {
    const { user } = recent(res);
    const codes = await account.mfaNewRecoveryCodes(
      user,
      codeSchema.parse(req.body).code,
      ctx(req, res),
    );
    res.json({ recoveryCodes: codes });
  });

  // ---- pause the account
  router.post("/deactivate", sensitiveLimiter, async (req, res) => {
    const { user } = recent(res);
    await account.deactivate(user, ctx(req, res));
    clearSessionCookie(res, cookie);
    res.status(204).end();
  });

  return router;
}
