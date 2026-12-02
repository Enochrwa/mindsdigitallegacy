import { Schema, model } from "mongoose";
import type { AvatarRepository } from "./avatar.js";

const avatarSchema = new Schema(
  {
    userId: { type: String, required: true },
    contentType: { type: String, enum: ["image/png", "image/jpeg", "image/webp"], required: true },
    data: { type: Buffer, required: true },
    updatedAt: { type: Date, required: true },
  },
  { collection: "profileimages", versionKey: false },
);
avatarSchema.index({ userId: 1 }, { unique: true });

export const AvatarModel = model("ProfileImage", avatarSchema);

export function createMongoAvatars(): AvatarRepository {
  return {
    async put(userId, avatar) {
      await AvatarModel.updateOne({ userId }, { $set: { ...avatar, userId } }, { upsert: true });
    },
    async get(userId) {
      const doc = await AvatarModel.findOne({ userId }).lean();
      if (doc === null) return null;
      return {
        contentType: doc.contentType,
        data: Buffer.from(doc.data.buffer),
        updatedAt: doc.updatedAt,
      };
    },
    async remove(userId) {
      await AvatarModel.deleteOne({ userId });
    },
  };
}
