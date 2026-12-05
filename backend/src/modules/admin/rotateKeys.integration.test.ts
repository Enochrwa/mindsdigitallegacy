import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { UserModel } from "../users/users.model.js";
import { resealTotpSecrets } from "./rotateKeys.js";
import { createSecretBox } from "./totp.js";

/** Runs against a real MongoDB when MONGODB_TEST_URI is set (CI service container). Skipped otherwise. */
const uri = process.env["MONGODB_TEST_URI"];

describe.skipIf(uri === undefined)("authenticator key rotation (integration)", () => {
  beforeAll(async () => {
    mongoose.set("sanitizeFilter", true);
    await mongoose.connect(uri as string, { dbName: `mdl_keys_${Date.now()}` });
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it("moves secrets to the new key, once", async () => {
    const oldBox = createSecretBox("old-key-material-old-key-material");
    const newOnly = createSecretBox("new-key-material-new-key-material");
    const both = createSecretBox(
      "new-key-material-new-key-material",
      "old-key-material-old-key-material",
    );
    await UserModel.collection.insertMany([
      { email: "a@example.rw", totp: { secretEnc: oldBox.seal("SECRETA") } },
      { email: "b@example.rw" },
    ]);
    expect(await resealTotpSecrets(both)).toEqual({ resealed: 1, current: 0, failed: 0 });
    expect(await resealTotpSecrets(both)).toEqual({ resealed: 0, current: 1, failed: 0 });
    const doc = await UserModel.collection.findOne({ email: "a@example.rw" });
    const sealed = (doc?.["totp"] as { secretEnc: string }).secretEnc;
    expect(newOnly.open(sealed)).toBe("SECRETA");
  });
});
