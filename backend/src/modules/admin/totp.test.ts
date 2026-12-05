import { describe, expect, it } from "vitest";
import {
  base32Decode,
  base32Encode,
  createSecretBox,
  generateRecoveryCodes,
  hashRecoveryCode,
  hotp,
  otpauthUri,
  parseSecondFactorCode,
  verifyTotp,
} from "./totp.js";

// RFC 6238 appendix B uses the ASCII secret "12345678901234567890"; the 6-digit values are the last 6 of the 8-digit ones.
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("totp", () => {
  it("matches the RFC 6238 test vectors", () => {
    const secret = base32Decode(RFC_SECRET);
    expect(hotp(secret, Math.floor(59 / 30))).toBe("287082");
    expect(hotp(secret, Math.floor(1111111109 / 30))).toBe("081804");
    expect(hotp(secret, Math.floor(1234567890 / 30))).toBe("005924");
  });

  it("round-trips base32", () => {
    const bytes = Buffer.from("hello world, mdl");
    expect(base32Decode(base32Encode(bytes)).equals(bytes)).toBe(true);
  });

  it("accepts the current step and one neighbour, rejects others, and refuses replays", () => {
    const at = new Date(1234567890 * 1000);
    expect(verifyTotp(RFC_SECRET, "005924", at)).toBe(Math.floor(1234567890 / 30));
    expect(verifyTotp(RFC_SECRET, "005924", new Date(at.getTime() + 30_000))).not.toBeNull();
    expect(verifyTotp(RFC_SECRET, "005924", new Date(at.getTime() + 120_000))).toBeNull();
    expect(verifyTotp(RFC_SECRET, "000000", at)).toBeNull();
    expect(verifyTotp(RFC_SECRET, "12345", at)).toBeNull();
    expect(verifyTotp(RFC_SECRET, "005924", at, Math.floor(1234567890 / 30))).toBeNull();
  });

  it("seals secrets with authenticated encryption", () => {
    const box = createSecretBox("k".repeat(32));
    const sealed = box.seal("SECRET");
    expect(sealed).not.toContain("SECRET");
    expect(box.open(sealed)).toBe("SECRET");
    expect(() => createSecretBox("other".repeat(8)).open(sealed)).toThrow();
    expect(() => box.open(sealed.slice(0, -2) + "AA")).toThrow();
  });

  it("makes distinct recovery codes whose hash ignores dashes and case", () => {
    const codes = generateRecoveryCodes();
    expect(new Set(codes).size).toBe(10);
    expect(hashRecoveryCode(codes[0] ?? "")).toBe(
      hashRecoveryCode((codes[0] ?? "").toLowerCase().replace("-", "")),
    );
  });

  it("builds a standard otpauth link: issuer:account label, secret, 6 digits, 30 seconds", () => {
    const uri = otpauthUri("JBSWY3DPEHPK3PXP", "ada+test@example.rw");
    const url = new URL(uri);
    expect(url.protocol).toBe("otpauth:");
    expect(url.host).toBe("totp");
    // The colon between issuer and account is NOT encoded (that is what the Key URI format and every app expects).
    expect(uri.startsWith("otpauth://totp/MDL:ada%2Btest%40example.rw?")).toBe(true);
    expect(url.searchParams.get("secret")).toBe("JBSWY3DPEHPK3PXP");
    expect(url.searchParams.get("issuer")).toBe("MDL");
    expect(url.searchParams.get("digits")).toBe("6");
    expect(url.searchParams.get("period")).toBe("30");
    expect(url.searchParams.get("algorithm")).toBe("SHA1");
  });

  it("reads codes the way people type them", () => {
    // Authenticator apps display "123 456"; people paste it as shown.
    expect(parseSecondFactorCode("123 456")).toEqual({ kind: "totp", code: "123456" });
    expect(parseSecondFactorCode(" 123456 ")).toEqual({ kind: "totp", code: "123456" });
    expect(parseSecondFactorCode("123\u00a0456")).toEqual({ kind: "totp", code: "123456" });
    expect(parseSecondFactorCode("12345")).toEqual({ kind: "recovery", code: "I2345" });
    expect(parseSecondFactorCode("abcde fghij")).toEqual({ kind: "recovery", code: "ABCDEFGHIJ" });
    expect(parseSecondFactorCode("abcde-fghij")).toEqual({ kind: "recovery", code: "ABCDEFGHIJ" });
  });

  it("hashes a recovery code the same whatever spaces, dashes or case were typed", () => {
    const [code = ""] = generateRecoveryCodes(1);
    expect(hashRecoveryCode(code.replace("-", " ").toLowerCase())).toBe(hashRecoveryCode(code));
  });
});
