import { Types, trusted } from "mongoose";
import { AgreementModel } from "./instructors.model.js";
import type { InstructorAgreement, InstructorAgreementRepository } from "./instructors.types.js";

type Id = { toString(): string };
const oid = (v: string): boolean => Types.ObjectId.isValid(v);

interface Doc {
  _id: Id;
  userId: Id;
  version: string;
  acceptedAt: Date;
  recordedBy: Id;
  note?: string | null;
  createdAt: Date;
}

const toAgreement = (d: Doc): InstructorAgreement => ({
  id: d._id.toString(),
  userId: d.userId.toString(),
  version: d.version,
  acceptedAt: d.acceptedAt,
  recordedBy: d.recordedBy.toString(),
  note: d.note ?? undefined,
  createdAt: d.createdAt,
});

export function createMongoAgreementRepository(): InstructorAgreementRepository {
  return {
    async listForUser(userId) {
      if (!oid(userId)) return [];
      const docs = await AgreementModel.find({ userId }).sort({ acceptedAt: -1 }).lean();
      return (docs as unknown as Doc[]).map(toAgreement);
    },
    async hasVersion(userId, version) {
      if (!oid(userId)) return false;
      return (await AgreementModel.exists({ userId, version })) !== null;
    },
    async record({ userId, version, acceptedAt, recordedBy, note, now }) {
      // Idempotent: recording the same version twice keeps the first record.
      const d = await AgreementModel.findOneAndUpdate(
        { userId, version },
        {
          $setOnInsert: {
            userId,
            version,
            acceptedAt,
            recordedBy,
            createdAt: now,
            ...(note === undefined ? {} : { note }),
          },
        },
        { upsert: true, returnDocument: "after" },
      ).lean();
      return toAgreement(d);
    },
    async withVersion(userIds, version) {
      const ids = userIds.filter(oid);
      if (ids.length === 0) return new Set();
      const docs = await AgreementModel.find({ userId: trusted({ $in: ids }), version })
        .select({ userId: 1 })
        .lean();
      return new Set(docs.map((d) => String(d.userId)));
    },
    async removeAllForUser(userId) {
      if (!oid(userId)) return 0;
      return (await AgreementModel.deleteMany({ userId })).deletedCount;
    },
  };
}
