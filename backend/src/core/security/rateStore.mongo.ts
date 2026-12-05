import { Schema, model } from "mongoose";
import type { RateStore } from "./rateStore.js";

const counterSchema = new Schema(
  {
    _id: { type: String, required: true },
    hits: { type: Number, required: true },
    resetAt: { type: Date, required: true },
  },
  { versionKey: false, collection: "rate_counters" },
);
// MongoDB removes finished windows itself.
counterSchema.index({ resetAt: 1 }, { expireAfterSeconds: 0 });

export const RateCounterModel = model("RateCounter", counterSchema);

/** Shared by every API instance. One atomic update per hit, so concurrent requests are all counted. */
export function createMongoRateStore(now: () => Date = () => new Date()): RateStore {
  return {
    async hit(key, windowMs) {
      const at = now();
      const running = { $gt: ["$resetAt", at] };
      // The native collection: the update is a fixed pipeline and the only outside value is the key.
      const doc = await RateCounterModel.collection.findOneAndUpdate(
        { _id: key as never },
        [
          {
            $set: {
              hits: { $cond: [running, { $add: ["$hits", 1] }, 1] },
              resetAt: { $cond: [running, "$resetAt", new Date(at.getTime() + windowMs)] },
            },
          },
        ],
        { upsert: true, returnDocument: "after" },
      );
      const found = doc as unknown as { hits: number; resetAt: Date };
      return { hits: found.hits, resetAt: found.resetAt };
    },
    async undo(key) {
      await RateCounterModel.collection.updateOne(
        { _id: key as never, hits: { $gt: 0 } },
        { $inc: { hits: -1 } },
      );
    },
    async clear(key) {
      await RateCounterModel.collection.deleteOne({ _id: key as never });
    },
  };
}
