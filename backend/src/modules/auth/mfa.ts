import { generateRecoveryCodes, hashRecoveryCode, verifyTotp } from "../admin/totp.js";
import type { SecretBox } from "../admin/totp.js";
import type { UserRepository } from "../users/users.repository.js";
import type { User } from "../users/users.types.js";

const FAILURES_BEFORE_LOCK = 5;
const LOCK_MS = 15 * 60_000;

export interface SecondFactorDeps {
  users: UserRepository;
  secretBox: SecretBox;
  now: () => Date;
}

export type SecondFactorResult =
  { ok: true; usedRecoveryCode: boolean; recoveryLeft: number } | { ok: false; locked: boolean };

/**
 * Checks an authenticator code or one recovery code. A good authenticator step cannot be replayed (the last
 * accepted 30-second step is remembered) and a recovery code works once. Wrong guesses count towards the same
 * lock-out as wrong passwords, so the 6-digit space cannot be walked through.
 */
export async function checkSecondFactor(
  deps: SecondFactorDeps,
  user: User,
  rawCode: string,
): Promise<SecondFactorResult> {
  const { users, secretBox, now } = deps;
  const totp = user.totp;
  if (totp?.enabledAt === undefined) return { ok: false, locked: false };
  const code = rawCode.trim();

  const fail = async (): Promise<SecondFactorResult> => {
    const failures = await users.incrementFailedLogins(user.id);
    const locked = failures >= FAILURES_BEFORE_LOCK;
    if (locked) await users.lockUntil(user.id, new Date(now().getTime() + LOCK_MS));
    return { ok: false, locked };
  };

  if (user.lockedUntil !== undefined && user.lockedUntil > now())
    return { ok: false, locked: true };

  if (/^\d{6}$/.test(code)) {
    const step = verifyTotp(secretBox.open(totp.secretEnc), code, now(), totp.lastStep);
    if (step === null) return fail();
    await users.setTotp(user.id, { ...totp, lastStep: step });
    await users.clearLoginState(user.id);
    return { ok: true, usedRecoveryCode: false, recoveryLeft: totp.recoveryHashes.length };
  }
  const hash = hashRecoveryCode(code);
  if (!totp.recoveryHashes.includes(hash)) return fail();
  const remaining = totp.recoveryHashes.filter((h) => h !== hash);
  await users.setTotp(user.id, { ...totp, recoveryHashes: remaining });
  await users.clearLoginState(user.id);
  return { ok: true, usedRecoveryCode: true, recoveryLeft: remaining.length };
}

export { generateRecoveryCodes, hashRecoveryCode };
