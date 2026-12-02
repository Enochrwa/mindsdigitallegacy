import { trusted } from "mongoose";
import { SessionModel } from "./sessions.model.js";
import type { Session, SessionRepository } from "./sessions.types.js";

interface SessionDoc {
  _id: { toString(): string };
  userId: { toString(): string };
  tokenHash: string;
  family: string;
  createdAt: Date;
  lastUsedAt: Date;
  expiresAt: Date;
  absoluteExpiresAt: Date;
  rotatedAt?: Date | null;
  mfaVerifiedAt?: Date | null;
  reauthAt?: Date | null;
  userAgentSummary: string;
  ipPrefix: string;
  place?: string | null;
}

function toSession(doc: SessionDoc): Session {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    tokenHash: doc.tokenHash,
    family: doc.family,
    createdAt: doc.createdAt,
    lastUsedAt: doc.lastUsedAt,
    expiresAt: doc.expiresAt,
    absoluteExpiresAt: doc.absoluteExpiresAt,
    rotatedAt: doc.rotatedAt ?? undefined,
    mfaVerifiedAt: doc.mfaVerifiedAt ?? undefined,
    reauthAt: doc.reauthAt ?? undefined,
    place: doc.place ?? undefined,
    userAgentSummary: doc.userAgentSummary,
    ipPrefix: doc.ipPrefix,
  };
}

export function createMongoSessionRepository(): SessionRepository {
  return {
    async create(session) {
      const doc = await SessionModel.create(session);
      return toSession(doc.toObject());
    },
    async findByTokenHash(tokenHash) {
      const doc = await SessionModel.findOne({ tokenHash }).lean();
      return doc === null ? null : toSession(doc);
    },
    async markRotated(id, at) {
      await SessionModel.updateOne({ _id: id }, { $set: { rotatedAt: at } });
    },
    async touch(id, lastUsedAt, expiresAt) {
      await SessionModel.updateOne({ _id: id }, { $set: { lastUsedAt, expiresAt } });
    },
    async revokeFamily(family) {
      await SessionModel.deleteMany({ family });
    },
    async setMfaVerified(family, at) {
      await SessionModel.updateMany({ family }, { $set: { mfaVerifiedAt: at } });
    },
    async setReauth(family, at) {
      await SessionModel.updateMany({ family }, { $set: { reauthAt: at } });
    },
    async listActiveForUser(userId, now) {
      const docs = await SessionModel.find({
        userId,
        rotatedAt: trusted({ $exists: false }),
        expiresAt: trusted({ $gt: now }),
        absoluteExpiresAt: trusted({ $gt: now }),
      })
        .sort({ lastUsedAt: -1 })
        .lean();
      return docs.map(toSession);
    },
    async revokeAllForUser(userId, exceptFamily) {
      await SessionModel.deleteMany({
        userId,
        ...(exceptFamily === undefined ? {} : { family: trusted({ $ne: exceptFamily }) }),
      });
    },
  };
}
