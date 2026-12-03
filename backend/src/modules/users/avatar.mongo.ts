import { randomUUID } from "node:crypto";
import { Schema, model, trusted } from "mongoose";
import type { ObjectStore } from "../../core/storage/objectStore.js";
import type { AvatarRepository, AvatarType, StoredAvatar } from "./avatar.js";

/**
 * Photo records. With object storage configured the bytes live in the private bucket and the record holds
 * `objectKey`; without it (local work, or before the switch) the bytes live here in `data`. Reading handles
 * both, so older photos keep working until `npm run media:migrate` moves them.
 */
const avatarSchema = new Schema(
  {
    userId: { type: String, required: true },
    contentType: { type: String, enum: ["image/png", "image/jpeg", "image/webp"], required: true },
    data: { type: Buffer },
    objectKey: { type: String, maxlength: 200 },
    updatedAt: { type: Date, required: true },
  },
  { collection: "profileimages", versionKey: false },
);
avatarSchema.index({ userId: 1 }, { unique: true });

export const AvatarModel = model("ProfileImage", avatarSchema);

const EXTENSION: Record<AvatarType, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/** A new key for every upload, so a half-finished replacement can never overwrite the photo in use. */
const newKey = (userId: string, type: AvatarType): string =>
  `avatars/${userId}/${randomUUID()}.${EXTENSION[type]}`;

export interface AvatarStorageOptions {
  store?: ObjectStore | undefined;
  /** Told about an old object that could not be deleted after a replacement. The upload still succeeds. */
  onOrphan?: (objectKey: string, err: unknown) => void;
}

export function createMongoAvatars({
  store,
  onOrphan,
}: AvatarStorageOptions = {}): AvatarRepository {
  /** A record that points at the bucket cannot be served or deleted without it: fail loudly, never silently. */
  function bucket(): ObjectStore {
    if (store === undefined) {
      throw new Error("this photo is in object storage but the R2 settings are missing");
    }
    return store;
  }

  async function discard(objectKey: string): Promise<void> {
    try {
      await bucket().delete(objectKey);
    } catch (err) {
      onOrphan?.(objectKey, err);
    }
  }

  return {
    async put(userId, avatar: StoredAvatar) {
      const { contentType, data, updatedAt } = avatar;
      // Upload first: if it fails, the record and the old photo are untouched.
      const objectKey = store === undefined ? undefined : newKey(userId, contentType);
      if (objectKey !== undefined) await bucket().put(objectKey, data, contentType);

      // `returnDocument: "before"` hands back what was replaced, atomically, so two uploads cannot lose a key.
      const previous = await AvatarModel.findOneAndUpdate(
        { userId },
        objectKey === undefined
          ? { $set: { userId, contentType, updatedAt, data }, $unset: { objectKey: 1 } }
          : { $set: { userId, contentType, updatedAt, objectKey }, $unset: { data: 1 } },
        { upsert: true, returnDocument: "before" },
      ).lean();
      if (previous?.objectKey) await discard(previous.objectKey);
    },

    async get(userId) {
      const doc = await AvatarModel.findOne({ userId }).lean();
      if (doc === null) return null;
      const { contentType, updatedAt } = doc;
      if (doc.objectKey) {
        const data = await bucket().get(doc.objectKey);
        return data === null ? null : { contentType, data, updatedAt };
      }
      return doc.data ? { contentType, data: Buffer.from(doc.data.buffer), updatedAt } : null;
    },

    async remove(userId) {
      const doc = await AvatarModel.findOne({ userId }).select({ objectKey: 1 }).lean();
      if (doc === null) return;
      // Object first. If that fails the record stays, so removal (and account purge) can be retried.
      if (doc.objectKey) await bucket().delete(doc.objectKey);
      await AvatarModel.deleteOne({ userId });
    },
  };
}

/** Moves photos still held in the database into object storage. Safe to run again after any failure. */
export async function migrateAvatars(
  store: ObjectStore,
  { dryRun = false }: { dryRun?: boolean } = {},
): Promise<{ pending: number; moved: number }> {
  const pending = { objectKey: trusted({ $exists: false }), data: trusted({ $exists: true }) };
  const total = await AvatarModel.countDocuments(pending);
  let moved = 0;
  if (dryRun) return { pending: total, moved };
  for await (const doc of AvatarModel.find(pending).lean().cursor()) {
    if (!doc.data) continue;
    const objectKey = newKey(doc.userId, doc.contentType);
    await store.put(objectKey, Buffer.from(doc.data.buffer), doc.contentType);
    // Only if the photo has not changed since it was read.
    const done = await AvatarModel.updateOne(
      { _id: doc._id, updatedAt: doc.updatedAt, objectKey: trusted({ $exists: false }) },
      { $set: { objectKey }, $unset: { data: 1 } },
    );
    if (done.modifiedCount === 1) moved += 1;
    else await store.delete(objectKey);
  }
  return { pending: total, moved };
}
