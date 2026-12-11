import { Router } from "express";
import type { RequestHandler } from "express";
import { AppError, getRequestId } from "../../core/errors.js";
import { clearSessionCookie, setSessionCookie } from "../../core/http/cookies.js";
import type { SessionCookieConfig } from "../../core/http/cookies.js";
import { requireHuman } from "../../core/security/turnstile.js";
import type { HumanCheck } from "../../core/security/turnstile.js";
import { authLocals, contextOf, requireAuth } from "./auth.middleware.js";
import {
  emailChangeConfirmSchema,
  forgotSchema,
  loginMfaEmailSchema,
  loginMfaSchema,
  loginSchema,
  registerSchema,
  resetSchema,
  tokenSchema,
} from "./auth.schema.js";
import type { AuthService } from "./auth.service.js";
import type { AccountService } from "./account.service.js";

interface Deps {
  auth: AuthService;
  account: AccountService;
  cookie: SessionCookieConfig;
  limiter: RequestHandler;
  /** Turnstile on the public forms. Absent = not configured. */
  humanCheck?: HumanCheck | undefined;
  /** Stricter cap on "email me a code" requests, so the form cannot be used to flood a mailbox. */
  emailCodeLimiter?: RequestHandler;
  /** Emergency switch from settings: false refuses new sign-ups. */
  registrationOpen?: () => Promise<boolean>;
  /** Pilot: refuses a sign-up without a usable invitation (see modules/pilot). */
  pilotPrecheck?: (inviteCode: string | undefined) => Promise<void>;
}

export function createAuthRouter({
  auth,
  account,
  cookie,
  limiter,
  humanCheck,
  emailCodeLimiter,
  registrationOpen,
  pilotPrecheck,
}: Deps): Router {
  const router = Router();
  const ctx = (req: Parameters<typeof contextOf>[0], res: Parameters<typeof getRequestId>[0]) =>
    contextOf(req, getRequestId(res));

  // Same response whether or not the address was already registered.
  router.post("/register", limiter, requireHuman(humanCheck, "register"), async (req, res) => {
    if (registrationOpen !== undefined && !(await registrationOpen())) {
      throw new AppError(
        503,
        "REGISTRATION_CLOSED",
        "New sign-ups are paused for a short while. Please try again later.",
      );
    }
    const input = registerSchema.parse(req.body);
    await pilotPrecheck?.(input.inviteCode);
    await auth.register(input, ctx(req, res));
    res.status(202).json({
      status: "check_your_email",
      message: "If this address can be registered, we have sent a verification link.",
    });
  });

  router.post("/verify-email", limiter, async (req, res) => {
    await auth.verifyEmail(tokenSchema.parse(req.body).token, ctx(req, res));
    res.json({ status: "verified" });
  });

  const humanResend = requireHuman(humanCheck, "resend-verification");
  router.post("/verify-email/resend", limiter, humanResend, async (req, res) => {
    await auth.resendVerification(forgotSchema.parse(req.body).email, ctx(req, res));
    res.status(202).json({
      status: "check_your_email",
      message: "If this address has an unverified account, we have sent a new link.",
    });
  });

  router.post("/guardian/confirm", limiter, async (req, res) => {
    await auth.confirmGuardian(tokenSchema.parse(req.body).token, ctx(req, res));
    res.json({ status: "guardian_consent_recorded" });
  });

  router.post("/login", limiter, requireHuman(humanCheck, "login"), async (req, res) => {
    const input = loginSchema.parse(req.body);
    const result = await auth.login(input.email, input.password, ctx(req, res));
    if (result.kind === "mfa_required") {
      // No session yet: the person must still send the authenticator (or a recovery) code.
      res.json({ status: "mfa_required", mfaToken: result.mfaToken });
      return;
    }
    setSessionCookie(res, cookie, result.token, result.maxAgeSeconds);
    res.json({ status: "signed_in" });
  });

  router.post("/login/mfa", limiter, async (req, res) => {
    const input = loginMfaSchema.parse(req.body);
    const result = await auth.loginMfa(input.mfaToken, input.code, ctx(req, res), input.method);
    setSessionCookie(res, cookie, result.token, result.maxAgeSeconds);
    res.json({ status: "signed_in" });
  });

  /** Third way in: a 6-digit code emailed to the account's verified address (at the second step only). */
  router.post("/login/mfa/email", emailCodeLimiter ?? limiter, async (req, res) => {
    const input = loginMfaEmailSchema.parse(req.body);
    const sent = await auth.sendMfaEmailCode(input.mfaToken, ctx(req, res));
    res.json({ status: "sent", sentTo: sent.sentTo });
  });

  /** Opened from the link sent to the NEW address. The link alone proves the mailbox; no session is needed. */
  router.post("/email-change/confirm", limiter, async (req, res) => {
    await account.confirmEmailChange(emailChangeConfirmSchema.parse(req.body).token, ctx(req, res));
    res.json({ status: "email_changed" });
  });

  /** Lets the sign-up form say "taken" before the person submits. Rate-limited; reveals only username use. */
  router.get("/username-available", limiter, async (req, res) => {
    res.json(await account.usernameStatus(req.query["u"]));
  });

  router.post("/logout", requireAuth(auth, cookie), async (req, res) => {
    const { user, sessionToken } = authLocals(res);
    await auth.logout(sessionToken, user.id, ctx(req, res));
    clearSessionCookie(res, cookie);
    res.status(204).end();
  });

  const humanForgot = requireHuman(humanCheck, "forgot-password");
  router.post("/password/forgot", limiter, humanForgot, async (req, res) => {
    await auth.requestPasswordReset(forgotSchema.parse(req.body).email, ctx(req, res));
    res.status(202).json({
      status: "check_your_email",
      message: "If an account exists for this address, we have sent a reset link.",
    });
  });

  router.post("/password/reset", limiter, async (req, res) => {
    const input = resetSchema.parse(req.body);
    await auth.resetPassword(input.token, input.password, ctx(req, res));
    res.json({ status: "password_updated" });
  });

  return router;
}
