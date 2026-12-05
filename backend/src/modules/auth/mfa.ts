import { AppError } from "../../core/errors.js";
import {
  generateRecoveryCodes,
  hashRecoveryCode,
  matchTotp,
  parseSecondFactorCode,
} from "../admin/totp.js";
import { hashToken } from "../../core/security/tokens.js";
import type { AuthTokenRepository } from "./authTokens.js";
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
      /**
       * The code was right, but it was already accepted once (an authenticator code is good for one use). This is
       * not a wrong guess, so it is not counted towards the lock-out; the person only needs to wait for the next code.
       */
      alreadyUsed?: boolean;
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
    const step = matchTotp(secretBox.open(totp.secretEnc), input.code, now());
    if (step === null) return fail();
    // A genuine code that was already used (for example the one typed to switch two-step verification on, a
    // few seconds ago) is told apart from a wrong one, so the person knows to wait for the next code.
    if (totp.lastStep !== undefined && step <= totp.lastStep)
      return { ok: false, locked: false, lockedBefore: false, alreadyUsed: true };
    // The marker moves forward only for one caller; a concurrent request with the same code loses here.
    if (!(await users.advanceTotpStep(user.id, step)))
      return { ok: false, locked: false, lockedBefore: false, alreadyUsed: true };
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
  if (result.alreadyUsed === true)
    return new AppError(
      400,
      "CODE_ALREADY_USED",
      "That code was already used. Wait for your app to show a new one (up to 30 seconds), then try again.",
    );
  return result.lockedBefore
    ? new AppError(
        429,
        "TOO_MANY_ATTEMPTS",
        "Too many wrong codes. Wait about 15 minutes, then try again.",
      )
    : new AppError(400, "INVALID_CODE", "That code is not right.");
}

// ---------------------------------------------------------------------------------------------------------
// Third way in: a one-time code sent to the account's verified email address. For people who have lost their
// phone and their recovery codes but can still open their mailbox. Only offered at the sign-in step (never for
// staff, whose second factor is the authenticator at the admin console), and only after the password (or the
// connected account) was already accepted.
// ---------------------------------------------------------------------------------------------------------

export const EMAIL_CODE_TTL_MS = 10 * 60_000;
export const EMAIL_CODE_RESEND_MS = 60_000;

/** The hash stored for an emailed code. It includes the account id so one person's code never matches another's. */
export const emailCodeHash = (userId: string, code: string): string =>
  hashToken(`mfa-email:${userId}:${code}`);

export interface EmailCodeDeps {
  users: UserRepository;
  tokens: AuthTokenRepository;
  now: () => Date;
}

/**
 * Checks an emailed code. It works once, within ten minutes, and wrong guesses count towards the same lock-out
 * as wrong authenticator codes, so six digits cannot be walked through.
 */
export async function checkEmailCode(
  deps: EmailCodeDeps,
  user: User,
  rawCode: string,
): Promise<SecondFactorResult> {
  const { users, tokens, now } = deps;
  if (user.lockedUntil !== undefined && user.lockedUntil > now())
    return { ok: false, locked: true, lockedBefore: true };
  const fail = async (): Promise<SecondFactorResult> => {
    const failures = await users.incrementFailedLogins(user.id);
    const locked = failures >= MFA_FAILURES_BEFORE_LOCK;
    if (locked) await users.lockUntil(user.id, new Date(now().getTime() + MFA_LOCK_MS));
    return { ok: false, locked, lockedBefore: false };
  };
  const code = rawCode.replace(/[\s-]/g, "");
  if (!/^\d{6}$/.test(code)) return fail();
  const owner = await tokens.consume("login_mfa_email", emailCodeHash(user.id, code), now());
  if (owner !== user.id) return fail();
  await users.clearLoginState(user.id);
  return { ok: true, usedRecoveryCode: false, recoveryLeft: user.totp?.recoveryHashes.length ?? 0 };
}

/** "ada.lovelace@example.rw" becomes "a•••@example.rw": enough to recognise, not enough to learn the address. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return "•••";
  return `${email.slice(0, 1)}•••${email.slice(at)}`;
}

export { generateRecoveryCodes, hashRecoveryCode };
