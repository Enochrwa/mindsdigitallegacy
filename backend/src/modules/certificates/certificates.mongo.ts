import { Types, trusted } from "mongoose";
import { CertificateModel } from "./certificates.model.js";
import { PUBLIC_ID_PATTERN } from "./certificates.types.js";
import type { Certificate, CertificateRepository } from "./certificates.types.js";

type Id = { toString(): string };
const oid = (v: string): boolean => Types.ObjectId.isValid(v);
const isDup = (e: unknown): boolean =>
  typeof e === "object" && e !== null && "code" in e && e.code === 11000;

interface Doc {
  _id: Id;
  publicId: string;
  userId: Id;
  courseId: Id;
  learnerName: string;
  courseTitle: string;
  competencies?: string[];
  issuedAt: Date;
  hidden?: boolean;
  revokedAt?: Date | null;
  revokedBy?: Id | null;
  revokeReason?: string | null;
}

const toCertificate = (d: Doc): Certificate => ({
  id: d._id.toString(),
  publicId: d.publicId,
  userId: d.userId.toString(),
  courseId: d.courseId.toString(),
  learnerName: d.learnerName,
  courseTitle: d.courseTitle,
  competencies: d.competencies ?? [],
  issuedAt: d.issuedAt,
  hidden: d.hidden ?? false,
  revokedAt: d.revokedAt ?? undefined,
  revokedBy: d.revokedBy ? d.revokedBy.toString() : undefined,
  revokeReason: d.revokeReason ?? undefined,
});

export function createMongoCertificateRepository(): CertificateRepository {
  const one = async (filter: Record<string, unknown>): Promise<Certificate | null> => {
    const d = await CertificateModel.findOne(filter).lean();
    return d === null ? null : toCertificate(d);
  };
  return {
    async create(input) {
      try {
        const d = await CertificateModel.create(input);
        return toCertificate(d.toObject());
      } catch (e) {
        if (!isDup(e)) throw e;
        const existing = await one({ userId: input.userId, courseId: input.courseId });
        if (existing === null) throw e; // a public id collision: astronomically unlikely, so surface it
        return existing;
      }
    },
    findById: (id) => (oid(id) ? one({ _id: id }) : Promise.resolve(null)),
    // The format check keeps arbitrary text out of the query; anything else cannot match a stored id anyway.
    findByPublicId: (publicId) =>
      PUBLIC_ID_PATTERN.test(publicId) ? one({ publicId }) : Promise.resolve(null),
    findForUserCourse: (userId, courseId) =>
      oid(userId) && oid(courseId) ? one({ userId, courseId }) : Promise.resolve(null),
    async listForUser(userId) {
      if (!oid(userId)) return [];
      const docs = await CertificateModel.find({ userId }).sort({ issuedAt: -1 }).lean();
      return (docs as unknown as Doc[]).map(toCertificate);
    },
    async setHidden(id, hidden) {
      if (!oid(id)) return null;
      const d = await CertificateModel.findOneAndUpdate(
        { _id: id },
        { $set: { hidden } },
        { returnDocument: "after" },
      ).lean();
      return d === null ? null : toCertificate(d);
    },
    async revoke(id, { by, at, reason }) {
      if (!oid(id)) return null;
      const d = await CertificateModel.findOneAndUpdate(
        { _id: id },
        { $set: { revokedAt: at, revokedBy: by, revokeReason: reason } },
        { returnDocument: "after" },
      ).lean();
      return d === null ? null : toCertificate(d);
    },
    async list({ status, page, pageSize }) {
      const f: Record<string, unknown> = {};
      if (status === "valid") f["revokedAt"] = trusted({ $exists: false });
      if (status === "revoked") f["revokedAt"] = trusted({ $exists: true });
      const filter = trusted(f) as never;
      const [docs, total] = await Promise.all([
        CertificateModel.find(filter)
          .sort({ issuedAt: -1 })
          .skip((page - 1) * pageSize)
          .limit(pageSize)
          .lean(),
        CertificateModel.countDocuments(filter),
      ]);
      return { items: (docs as unknown as Doc[]).map(toCertificate), total, page, pageSize };
    },
    async removeAllForUser(userId) {
      if (!oid(userId)) return 0;
      return (await CertificateModel.deleteMany({ userId })).deletedCount;
    },
  };
}
