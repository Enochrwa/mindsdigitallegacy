import { Router } from "express";
import { z } from "zod";
import { AppError } from "../../core/errors.js";
import { authLocals } from "../auth/auth.middleware.js";
import { actorOf } from "./admin.context.js";
import type { AdminDeps, StaffGuards } from "./admin.context.js";
import { checkSecondFactor, secondFactorError } from "../auth/mfa.js";
import {
  generateRecoveryCodes,
  generateSecret,
  hashRecoveryCode,
  otpauthUri,
  parseSecondFactorCode,
  stepOf,
  verifyTotp,
} from "./totp.js";

const codeSchema = z.strictObject({ code: z.string().trim().min(6).max(24) });

/** Second-factor setup and verification for staff. Only needs a staff session, not a verified one. */
export function createMfaRouter(deps: AdminDeps, guards: StaffGuards): Router {
  const router = Router();
  const { users, sessions } = deps;

  router.post("/mfa/setup", ...guards.session, deps.strictLimiter, async (req, res) => {
    const actor = actorOf(deps, req, res);
    if (actor.user.totp?.enabledAt !== undefined)
      throw new AppError(409, "CONFLICT", "Two-step verification is already on.");
    const secret = generateSecret();
    await users.setTotp(actor.user.id, {
      secretEnc: deps.secretBox.seal(secret),
      recoveryHashes: [],
    });
    await actor.record("admin.mfa.setup", { targetType: "user", targetId: actor.user.id });
    res.json({ secret, otpauthUri: otpauthUri(secret, actor.user.email) });
  });

  /** Confirms the first code, switches the factor on, and returns the recovery codes exactly once. */
  router.post("/mfa/enable", ...guards.session, deps.strictLimiter, async (req, res) => {
    const actor = actorOf(deps, req, res);
    const { code } = codeSchema.parse(req.body);
    const totp = actor.user.totp;
    if (totp === undefined || totp.enabledAt !== undefined)
      throw new AppError(409, "CONFLICT", "Start the setup first.");
    const typed = parseSecondFactorCode(code);
    const step =
      typed.kind === "totp"
        ? verifyTotp(deps.secretBox.open(totp.secretEnc), typed.code, deps.now())
        : null;
    if (step === null)
      throw new AppError(
        400,
        "INVALID_CODE",
        "That code is not right. Check the time on your phone and try again.",
      );
    const recovery = generateRecoveryCodes();
    await users.setTotp(actor.user.id, {
      secretEnc: totp.secretEnc,
      enabledAt: deps.now(),
      recoveryHashes: recovery.map(hashRecoveryCode),
      lastStep: step,
    });
    await sessions.setMfaVerified(authLocals(res).sessionFamily, deps.now());
    await actor.record("admin.mfa.enable", { targetType: "user", targetId: actor.user.id });
    res.json({ recoveryCodes: recovery });
  });

  /**
   * Accepts an authenticator code or one recovery code. Uses the same checker as the sign-in step, so the
   * lock-out is enforced here too (a locked account cannot keep guessing), a code cannot be replayed even by
   * two requests racing, and "123 456" works like "123456".
   */
  router.post("/mfa/verify", ...guards.session, deps.strictLimiter, async (req, res) => {
    const actor = actorOf(deps, req, res);
    const { code } = codeSchema.parse(req.body);
    if (actor.user.totp?.enabledAt === undefined)
      throw new AppError(409, "CONFLICT", "Two-step verification is not set up.");

    const result = await checkSecondFactor(
      { users, secretBox: deps.secretBox, now: deps.now },
      actor.user,
      code,
    );
    if (!result.ok) {
      await actor.record("admin.mfa.failure", {
        targetType: "user",
        targetId: actor.user.id,
        detail: result.locked ? "locked" : "code",
      });
      throw secondFactorError(result);
    }
    if (result.usedRecoveryCode) {
      await actor.record("admin.mfa.recovery_used", {
        targetType: "user",
        targetId: actor.user.id,
        detail: `${String(result.recoveryLeft)} left`,
      });
    }
    await sessions.setMfaVerified(authLocals(res).sessionFamily, deps.now());
    await actor.record("admin.mfa.verify", { targetType: "user", targetId: actor.user.id });
    res.status(204).end();
  });

  return router;
}

/** Exported for tests that need the current step. */
export { stepOf };
