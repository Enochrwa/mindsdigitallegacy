import { Types } from "mongoose";
import { escapeRegex } from "../../core/page.js";
import { CaseStudyModel } from "./casestudies.model.js";
import { DuplicateSlugError } from "./casestudies.types.js";
import type { CaseStudy, CaseStudyRepository } from "./casestudies.types.js";

const oid = (v: string): boolean => Types.ObjectId.isValid(v);
const isDup = (e: unknown): boolean =>
  typeof e === "object" && e !== null && "code" in e && e.code === 11000;
const opt = <T>(v: T | null | undefined): T | undefined => v ?? undefined;

interface CaseStudyDoc {
  _id: { toString(): string };
  slug: string;
  title: string;
  sector: string;
  summary?: string | null;
  challenge?: string | null;
  approach?: string | null;
  result?: string | null;
  evidenceUrl?: string | null;
  clientName?: string | null;
  projectId?: { toString(): string } | null;
  consent?: {
    givenBy?: string | null;
    givenOn?: string | null;
    method?: NonNullable<CaseStudy["consent"]>["method"] | null;
    reference?: string | null;
    allowsClientName?: boolean | null;
    recordedBy?: { toString(): string } | null;
    recordedAt?: Date | null;
    withdrawnAt?: Date | null;
  } | null;
  status: CaseStudy["status"];
  publishedAt?: Date | null;
  version: number;
  createdBy: { toString(): string };
  createdAt: Date;
  updatedAt: Date;
}

const toCaseStudy = (d: CaseStudyDoc): CaseStudy => {
  const c = d.consent;
  const consent =
    c?.givenBy && c.givenOn && c.method && c.recordedBy && c.recordedAt
      ? {
          givenBy: c.givenBy,
          givenOn: c.givenOn,
          method: c.method,
          reference: opt(c.reference),
          allowsClientName: c.allowsClientName === true,
          recordedBy: c.recordedBy.toString(),
          recordedAt: c.recordedAt,
          withdrawnAt: opt(c.withdrawnAt),
        }
      : undefined;
  return {
    id: d._id.toString(),
    slug: d.slug,
    title: d.title,
    sector: d.sector,
    summary: d.summary ?? "",
    challenge: opt(d.challenge),
    approach: opt(d.approach),
    result: opt(d.result),
    evidenceUrl: opt(d.evidenceUrl),
    clientName: opt(d.clientName),
    projectId: d.projectId ? d.projectId.toString() : undefined,
    consent,
    status: d.status,
    publishedAt: opt(d.publishedAt),
    version: d.version,
    createdBy: d.createdBy.toString(),
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
};
const as = <T>(d: unknown): T => d as T;

export function createMongoCaseStudyRepository(): CaseStudyRepository {
  const one = async (filter: Record<string, unknown>): Promise<CaseStudy | null> => {
    const d = await CaseStudyModel.findOne(filter as never).lean();
    return d === null ? null : toCaseStudy(as<CaseStudyDoc>(d));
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
        return toCaseStudy(as<CaseStudyDoc>(d.toObject()));
      } catch (e) {
        if (isDup(e)) throw new DuplicateSlugError();
        throw e;
      }
    },
    findById: (id) => (oid(id) ? one({ _id: id }) : Promise.resolve(null)),
    findPublishedBySlug: (slug) => one({ slug, status: "published" }),
    async listPublished() {
      return (
        await CaseStudyModel.find({ status: "published" }).sort({ publishedAt: -1 }).lean()
      ).map((d) => toCaseStudy(as<CaseStudyDoc>(d)));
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
      return {
        items: docs.map((d) => toCaseStudy(as<CaseStudyDoc>(d))),
        total,
        page: q.page,
        pageSize: q.pageSize,
      };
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
      return d === null ? null : toCaseStudy(as<CaseStudyDoc>(d));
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
      return d === null ? null : toCaseStudy(as<CaseStudyDoc>(d));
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
      return d === null ? null : toCaseStudy(as<CaseStudyDoc>(d));
    },
    async remove(id) {
      if (!oid(id)) return false;
      const r = await CaseStudyModel.deleteOne({ _id: id, status: "draft" });
      return r.deletedCount === 1;
    },
  };
}
