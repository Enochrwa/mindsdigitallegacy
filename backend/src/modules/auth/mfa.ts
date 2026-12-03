import { AppError } from "../../core/errors.js";
import {
  generateRecoveryCodes,
  hashRecoveryCode,
  parseSecondFactorCode,
  verifyTotp,
} from "../admin/totp.js";
import type { SecretBox } from "../admin/totp.js";
import type { UserRepository } from "../users/users.repository.js";
import type { User } from "../users/users.types.js";

export const MFA_FAILURES_BEFORE_LOCK = 5;
export const MFA_LOCK_MS = 15 * 60_000;

export interface SecondFactorDeps {
  users: UserRepository;
  secretBox: SecretBox;
  now: () => Date;
}

export type SecondFactorResult =
  | { ok: true; usedRecoveryCode: boolean; recoveryLeft: number }
  | {
      ok: false;
      /** The account is locked now (this attempt may be the one that locked it). */
      locked: boolean;
      /** The account was already locked before this attempt, so the code was not even checked. */
      lockedBefore: boolean;
    };

/**
 * Checks an authenticator code or one recovery code. A good authenticator step cannot be replayed (the last
 * accepted 30-second step is remembered, and moved forward atomically so two racing requests cannot both
 * pass) and a recovery code works once (removed atomically). Wrong guesses count towards the same lock-out
 * as wrong passwords, so the 6-digit space cannot be walked through. Spaces and dashes in what was typed
 * ("123 456", "abcde fghij") are ignored and never counted as a wrong guess.
 */
export async function checkSecondFactor(
  deps: SecondFactorDeps,
  user: User,
  rawCode: string,
): Promise<SecondFactorResult> {
  const { users, secretBox, now } = deps;
  const totp = user.totp;
  if (totp?.enabledAt === undefined) return { ok: false, locked: false, lockedBefore: false };

  if (user.lockedUntil !== undefined && user.lockedUntil > now())
    return { ok: false, locked: true, lockedBefore: true };

  const fail = async (): Promise<SecondFactorResult> => {
    const failures = await users.incrementFailedLogins(user.id);
    const locked = failures >= MFA_FAILURES_BEFORE_LOCK;
    if (locked) await users.lockUntil(user.id, new Date(now().getTime() + MFA_LOCK_MS));
    return { ok: false, locked, lockedBefore: false };
  };

  const input = parseSecondFactorCode(rawCode);

  if (input.kind === "totp") {
    const step = verifyTotp(secretBox.open(totp.secretEnc), input.code, now(), totp.lastStep);
    if (step === null) return fail();
    // The marker moves forward only for one caller; a concurrent request with the same code loses here.
    if (!(await users.advanceTotpStep(user.id, step))) return fail();
    await users.clearLoginState(user.id);
    return { ok: true, usedRecoveryCode: false, recoveryLeft: totp.recoveryHashes.length };
  }

  const hash = hashRecoveryCode(input.code);
  if (!totp.recoveryHashes.includes(hash)) return fail();
  if (!(await users.consumeRecoveryHash(user.id, hash))) return fail();
  await users.clearLoginState(user.id);
  return { ok: true, usedRecoveryCode: true, recoveryLeft: totp.recoveryHashes.length - 1 };
}

/**
 * The error to send for a failed second-factor check: a plain "not right" for a wrong code, and a distinct
 * "too many attempts" (429) when the account was already locked, so the person knows to wait rather than
 * keep typing. The password was already proven (or the session exists) by the time this is reached.
 */
export function secondFactorError(result: Extract<SecondFactorResult, { ok: false }>): AppError {
  return result.lockedBefore
    ? new AppError(
        429,
        "TOO_MANY_ATTEMPTS",
        "Too many wrong codes. Wait about 15 minutes, then try again.",
      )
    : new AppError(400, "INVALID_CODE", "That code is not right.");
}

export { generateRecoveryCodes, hashRecoveryCode };
