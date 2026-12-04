import { trusted } from "mongoose";
import { UserModel } from "../users/users.model.js";
import type { SecretBox } from "./totp.js";

/** Re-encrypts every stored authenticator secret with the current key. Safe to run again. */
export async function resealTotpSecrets(
  box: SecretBox,
): Promise<{ resealed: number; current: number; failed: number }> {
  const result = { resealed: 0, current: 0, failed: 0 };
  // `trusted()` lets our own operator through `sanitizeFilter`.
  const cursor = UserModel.find({ "totp.secretEnc": trusted({ $type: "string" }) })
    .select("totp")
    .cursor();
  for await (const doc of cursor) {
    const sealed = doc.totp?.secretEnc;
    if (typeof sealed !== "string") continue;
    if (box.isCurrent(sealed)) {
      result.current += 1;
      continue;
    }
    try {
      await UserModel.updateOne(
        { _id: doc._id },
        { $set: { "totp.secretEnc": box.seal(box.open(sealed)) } },
      );
      result.resealed += 1;
    } catch {
      result.failed += 1;
    }
  }
  return result;
}
