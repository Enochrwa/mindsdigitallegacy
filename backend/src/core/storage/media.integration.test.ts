import mongoose, { Types } from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AvatarModel,
  createMongoAvatars,
  migrateAvatars,
} from "../../modules/users/avatar.mongo.js";
import { createR2Store } from "./objectStore.js";

/**
 * Real signed requests against an S3-compatible server and a real MongoDB. Runs when MONGODB_TEST_URI and
 * R2_TEST_ENDPOINT (with R2_TEST_BUCKET, R2_TEST_ACCESS_KEY_ID, R2_TEST_SECRET_ACCESS_KEY) are set, for
 * example against a local MinIO. Skipped otherwise.
 */
const uri = process.env["MONGODB_TEST_URI"];
const config = {
  endpoint: process.env["R2_TEST_ENDPOINT"] ?? "",
  bucket: process.env["R2_TEST_BUCKET"] ?? "",
  accessKeyId: process.env["R2_TEST_ACCESS_KEY_ID"] ?? "",
  secretAccessKey: process.env["R2_TEST_SECRET_ACCESS_KEY"] ?? "",
};
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const at = new Date("2026-12-01T10:00:00Z");
const photo = (data: Buffer) => ({ contentType: "image/png" as const, data, updatedAt: at });
const keyOf = async (userId: string): Promise<string> =>
  (await AvatarModel.findOne({ userId }).lean())?.objectKey ?? "";

describe.skipIf(uri === undefined || config.endpoint === "")("media storage (integration)", () => {
  const store = createR2Store(config);
  const avatars = createMongoAvatars({ store });

  beforeAll(async () => {
    mongoose.set("sanitizeFilter", true);
    await mongoose.connect(uri as string, { dbName: `mdl_media_${String(Date.now())}` });
  });
  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it("keeps bytes in the bucket, replaces cleanly and removes both", async () => {
    const user = new Types.ObjectId().toString();
    await avatars.put(user, photo(PNG));
    const first = await keyOf(user);
    expect(first).toMatch(new RegExp(`^avatars/${user}/`));
    expect((await AvatarModel.findOne({ userId: user }).lean())?.data).toBeUndefined();
    expect((await avatars.get(user))?.data.equals(PNG)).toBe(true);

    const next = Buffer.concat([PNG, Buffer.from([9])]);
    await avatars.put(user, photo(next));
    expect(await store.get(first)).toBeNull();
    expect((await avatars.get(user))?.data.equals(next)).toBe(true);

    const second = await keyOf(user);
    await avatars.remove(user);
    expect(await store.get(second)).toBeNull();
    expect(await avatars.get(user)).toBeNull();
    await avatars.remove(user); // safe to repeat
  });

  it("still serves photos saved in the database, and can move them", async () => {
    const user = new Types.ObjectId().toString();
    await createMongoAvatars().put(user, photo(PNG));
    expect((await avatars.get(user))?.data.equals(PNG)).toBe(true);
    expect(await migrateAvatars(store, { dryRun: true })).toEqual({ pending: 1, moved: 0 });
    expect(await migrateAvatars(store)).toEqual({ pending: 1, moved: 1 });
    expect(await migrateAvatars(store)).toEqual({ pending: 0, moved: 0 });
    expect((await avatars.get(user))?.data.equals(PNG)).toBe(true);
    await avatars.remove(user);
  });

  it("keeps the record when the bucket refuses, so removal can be retried", async () => {
    const user = new Types.ObjectId().toString();
    await avatars.put(user, photo(PNG));
    const wrong = createMongoAvatars({
      store: createR2Store({ ...config, secretAccessKey: "not-the-secret-key" }),
    });
    await expect(wrong.remove(user)).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    await expect(wrong.put(user, photo(PNG))).rejects.toMatchObject({ status: 503 });
    expect((await avatars.get(user))?.data.equals(PNG)).toBe(true);
    await avatars.remove(user);
  });
});
