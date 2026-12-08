import { Types } from "mongoose";
import { escapeRegex } from "../../core/page.js";
import { CaseStudyModel } from "./casestudies.model.js";
import { DuplicateSlugError } from "./casestudies.types.js";
import type { CaseStudy, CaseStudyRepository } from "./casestudies.types.js";

const oid = (v: string): boolean => Types.ObjectId.isValid(v);
const isDup = (e: unknown): boolean =>
  typeof e === "object" && e !== null && "code" in e && e.code === 11000;
const opt = <T>(v: T | null | undefined): T | undefined => v ?? undefined;

/* eslint-disable @typescript-eslint/no-explicit-any -- lean documents are mapped field by field below */
const toCaseStudy = (d: any): CaseStudy => ({
  id: String(d._id),
  slug: d.slug,
  title: d.title,
  sector: d.sector,
  summary: d.summary ?? "",
  challenge: opt(d.challenge),
  approach: opt(d.approach),
  result: opt(d.result),
  evidenceUrl: opt(d.evidenceUrl),
  clientName: opt(d.clientName),
  projectId: d.projectId ? String(d.projectId) : undefined,
  consent: d.consent?.givenBy
    ? {
        givenBy: d.consent.givenBy,
        givenOn: d.consent.givenOn,
        method: d.consent.method,
        reference: opt(d.consent.reference),
        allowsClientName: d.consent.allowsClientName === true,
        recordedBy: String(d.consent.recordedBy),
        recordedAt: d.consent.recordedAt,
        withdrawnAt: opt(d.consent.withdrawnAt),
      }
    : undefined,
  status: d.status,
  publishedAt: opt(d.publishedAt),
  version: d.version,
  createdBy: String(d.createdBy),
  createdAt: d.createdAt,
  updatedAt: d.updatedAt,
});
/* eslint-enable @typescript-eslint/no-explicit-any */

export function createMongoCaseStudyRepository(): CaseStudyRepository {
  const one = async (filter: Record<string, unknown>): Promise<CaseStudy | null> => {
    const d = await CaseStudyModel.findOne(filter as never).lean();
    return d === null ? null : toCaseStudy(d);
  };
  return {
    async create(input, now) {
      try {
        const d = await CaseStudyModel.create({
          ...input,
          status: "draft",
          version: 1,
          createdAt: now,
          updatedAt: now,
        });
        return toCaseStudy(d.toObject());
      } catch (e) {
        if (isDup(e)) throw new DuplicateSlugError();
        throw e;
      }
    },
    findById: (id) => (oid(id) ? one({ _id: id }) : Promise.resolve(null)),
    findPublishedBySlug: (slug) => one({ slug, status: "published" }),
    async listPublished() {
      return (await CaseStudyModel.find({ status: "published" }).sort({ publishedAt: -1 }).lean()).map(
        toCaseStudy,
      );
    },
    async list(q) {
      const filter: Record<string, unknown> = {};
      if (q.status) filter["status"] = q.status;
      if (q.q?.trim()) filter["title"] = new RegExp(escapeRegex(q.q.trim()), "i");
      const [docs, total] = await Promise.all([
        CaseStudyModel.find(filter as never)
          .sort({ updatedAt: -1 })
          .skip((q.page - 1) * q.pageSize)
          .limit(q.pageSize)
          .lean(),
        CaseStudyModel.countDocuments(filter as never),
      ]);
      return { items: docs.map(toCaseStudy), total, page: q.page, pageSize: q.pageSize };
    },
    async update(id, version, patch, now) {
      if (!oid(id)) return null;
      const set: Record<string, unknown> = { updatedAt: now };
      const unset: Record<string, 1> = {};
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined) unset[k] = 1;
        else set[k] = v;
      }
      const d = await CaseStudyModel.findOneAndUpdate(
        { _id: id, version },
        {
          $set: set,
          ...(Object.keys(unset).length > 0 ? { $unset: unset } : {}),
          $inc: { version: 1 },
        },
        { returnDocument: "after" },
      ).lean();
      return d === null ? null : toCaseStudy(d);
    },
    async setStatus(id, from, to, now) {
      if (!oid(id)) return null;
      const d = await CaseStudyModel.findOneAndUpdate(
        { _id: id, status: from },
        {
          $set: { status: to, updatedAt: now, ...(to === "published" ? { publishedAt: now } : {}) },
          $inc: { version: 1 },
        },
        { returnDocument: "after" },
      ).lean();
      return d === null ? null : toCaseStudy(d);
    },
    async withdrawConsent(id, now) {
      if (!oid(id)) return null;
      const d = await CaseStudyModel.findOneAndUpdate(
        { _id: id },
        {
          $set: { "consent.withdrawnAt": now, status: "draft", updatedAt: now },
          $inc: { version: 1 },
        },
        { returnDocument: "after" },
      ).lean();
      return d === null ? null : toCaseStudy(d);
    },
    async remove(id) {
      if (!oid(id)) return false;
      const r = await CaseStudyModel.deleteOne({ _id: id, status: "draft" });
      return r.deletedCount === 1;
    },
  };
}
