import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

/**
 * Time-based one-time passwords (RFC 6238, HMAC-SHA1, 6 digits, 30 s) implemented on node:crypto so
 * there is no extra dependency to trust. Compatible with Google Authenticator, Microsoft Authenticator,
 * Aegis, 1Password and similar apps.
 */
const STEP_SECONDS = 30;
const DIGITS = 6;
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer {
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of text.replace(/=+$/, "").toUpperCase()) {
    const idx = B32.indexOf(ch);
    if (idx < 0) throw new Error("invalid base32");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function generateSecret(): string {
  return base32Encode(randomBytes(20));
}

export function hotp(secret: Buffer, counter: number, digits = DIGITS): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac("sha1", secret).update(msg).digest();
  const offset = (hmac[hmac.length - 1] ?? 0) & 0xf;
  const code =
    (((hmac[offset] ?? 0) & 0x7f) << 24) |
    (((hmac[offset + 1] ?? 0) & 0xff) << 16) |
    (((hmac[offset + 2] ?? 0) & 0xff) << 8) |
    ((hmac[offset + 3] ?? 0) & 0xff);
  return String(code % 10 ** digits).padStart(digits, "0");
}

export const stepOf = (at: Date): number => Math.floor(at.getTime() / 1000 / STEP_SECONDS);

/**
 * Accepts the current step and one step either side (clock drift). Returns the matched step so the
 * caller can refuse a replay (a step at or before the last accepted one), or null when nothing matches.
 */
export function matchTotp(secretBase32: string, code: string, at: Date): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const secret = base32Decode(secretBase32);
  const current = stepOf(at);
  let matched: number | null = null;
  for (const step of [current - 1, current, current + 1]) {
    const expected = Buffer.from(hotp(secret, step));
    // Compare every candidate so timing does not reveal which one was close.
    if (timingSafeEqual(expected, Buffer.from(code)) && matched === null) matched = step;
  }
  return matched;
}

/**
 * Accepts the current step and one step either side (clock drift). Returns the matched step so the
 * caller can refuse a replay (a step at or before the last accepted one), or null when nothing matches.
 */
export function verifyTotp(
  secretBase32: string,
  code: string,
  at: Date,
  lastStep?: number,
): number | null {
  const matched = matchTotp(secretBase32, code, at);
  if (matched === null) return null;
  if (lastStep !== undefined && matched <= lastStep) return null;
  return matched;
}

/**
 * The otpauth:// link an authenticator app (or a QR code) carries. Per the Key URI format the label is
 * `issuer:account` with the two parts encoded separately and the colon left as is, which is what Google
 * Authenticator, Microsoft Authenticator, Authy, Aegis and 1Password all expect.
 */
export function otpauthUri(secretBase32: string, account: string, issuer = "MDL"): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  return `otpauth://totp/${label}?secret=${secretBase32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
}

export type SecondFactorInput = { kind: "totp"; code: string } | { kind: "recovery"; code: string };

/**
 * Reads what a person typed into a "code" box. Authenticator apps show codes as "123 456" and people paste
 * them that way; recovery codes may be typed in lower case, with or without the dash, or with spaces. All of
 * that is accepted, so a harmless formatting difference is never counted as a wrong guess.
 */
export function parseSecondFactorCode(raw: string): SecondFactorInput {
  const compact = raw.replace(/[\s\u200b-\u200d\ufeff\u2010-\u2015-]/g, "");
  return /^\d{6}$/.test(compact)
    ? { kind: "totp", code: compact }
    : { kind: "recovery", code: normalizeRecoveryCode(compact) };
}

/**
 * Recovery codes use the letters A-Z and the digits 2-7 only, so 0, 1 and 8 can never be part of one. People
 * copy them from a printout or a screenshot and read "O" as 0, "I" or "L" as 1 and "B" as 8, so those are read
 * back as the letters. Codes made before this change are unaffected: they never contained such digits.
 */
export const normalizeRecoveryCode = (code: string): string =>
  code.replace(/[\s-]/g, "").toUpperCase().replace(/0/g, "O").replace(/1/g, "I").replace(/8/g, "B");

/** AES-256-GCM for the stored secret. Format: v1.<iv>.<tag>.<ciphertext>, all base64url. */
/**
 * AES-256-GCM for stored authenticator secrets. While a key is being replaced (docs/17-operations.md), give
 * the old one as `previousKeyMaterial`: new values use the new key and old values still open.
 */
export function createSecretBox(keyMaterial: string, previousKeyMaterial?: string) {
  const derive = (material: string): Buffer => createHash("sha256").update(material).digest();
  const key = derive(keyMaterial);
  const previous = previousKeyMaterial === undefined ? undefined : derive(previousKeyMaterial);
  const openWith = (using: Buffer, iv: string, tag: string, body: string): string => {
    const decipher = createDecipheriv("aes-256-gcm", using, Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(body, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  };
  return {
    seal(plain: string): string {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
      return [
        "v1",
        iv.toString("base64url"),
        cipher.getAuthTag().toString("base64url"),
        body.toString("base64url"),
      ].join(".");
    },
    open(sealed: string): string {
      const [version, iv, tag, body] = sealed.split(".");
      if (version !== "v1" || iv === undefined || tag === undefined || body === undefined)
        throw new Error("bad sealed value");
      try {
        return openWith(key, iv, tag, body);
      } catch (err) {
        if (previous === undefined) throw err;
        return openWith(previous, iv, tag, body);
      }
    },
    /** True when the value was sealed with the current key. */
    isCurrent(sealed: string): boolean {
      const [, iv, tag, body] = sealed.split(".");
      if (iv === undefined || tag === undefined || body === undefined) return false;
      try {
        openWith(key, iv, tag, body);
        return true;
      } catch {
        return false;
      }
    },
  };
}
export type SecretBox = ReturnType<typeof createSecretBox>;

/** Ten single-use recovery codes, shown once. 10 base32 characters = 50 bits each. */
export function generateRecoveryCodes(count = 10): string[] {
  return Array.from({ length: count }, () => {
    const raw = base32Encode(randomBytes(7)).slice(0, 10);
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
}

export const hashRecoveryCode = (code: string): string =>
  createHash("sha256").update(normalizeRecoveryCode(code)).digest("hex");
