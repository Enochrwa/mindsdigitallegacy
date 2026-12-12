import { Types } from "mongoose";
import { escapeRegex } from "../../core/page.js";
import { PartnerModel } from "./partners.model.js";
import { PARTNER_STATUSES } from "./partners.types.js";
import type { Partner, PartnerRepository, PartnerStatus } from "./partners.types.js";

const oid = (v: string): boolean => Types.ObjectId.isValid(v);
const opt = <T>(v: T | null | undefined): T | undefined => v ?? undefined;
const as = <T>(d: unknown): T => d as T;

interface PartnerDoc {
  _id: { toString(): string };
  name: string;
  profileType: Partner["profileType"];
  models?: Partner["models"] | null;
  status: PartnerStatus;
  contactName?: string | null;
  contactEmail?: string | null;
  agreement?: {
    status?: Partner["agreement"]["status"] | null;
    signedOn?: string | null;
    signedByName?: string | null;
    reference?: string | null;
    updatedBy?: { toString(): string } | null;
    updatedAt?: Date | null;
  } | null;
  publicBlurb?: string | null;
  listPublicly?: boolean | null;
  leadIds?: { toString(): string }[] | null;
  notes?:
    | {
        id: string;
        kind: Partner["notes"][number]["kind"];
        text: string;
        by: { toString(): string };
        at: Date;
      }[]
    | null;
  version: number;
  createdBy: { toString(): string };
  createdAt: Date;
  updatedAt: Date;
}

const toPartner = (d: PartnerDoc): Partner => ({
  id: d._id.toString(),
  name: d.name,
  profileType: d.profileType,
  models: d.models ?? [],
  status: d.status,
  contactName: opt(d.contactName),
  contactEmail: opt(d.contactEmail),
  agreement: {
    status: d.agreement?.status ?? "none",
    signedOn: opt(d.agreement?.signedOn),
    signedByName: opt(d.agreement?.signedByName),
    reference: opt(d.agreement?.reference),
    updatedBy: d.agreement?.updatedBy ? d.agreement.updatedBy.toString() : undefined,
    updatedAt: opt(d.agreement?.updatedAt),
  },
  publicBlurb: opt(d.publicBlurb),
  listPublicly: d.listPublicly === true,
  leadIds: (d.leadIds ?? []).map((l) => l.toString()),
  notes: (d.notes ?? []).map((n) => ({ ...n, by: n.by.toString() })),
  version: d.version,
  createdBy: d.createdBy.toString(),
  createdAt: d.createdAt,
  updatedAt: d.updatedAt,
});

export function createMongoPartnerRepository(): PartnerRepository {
  return {
    async create(input, now) {
      const d = await PartnerModel.create({
        ...input,
        status: "prospect",
        agreement: { status: "none" },
        listPublicly: false,
        notes: [],
        version: 1,
        createdAt: now,
        updatedAt: now,
      });
      return toPartner(as<PartnerDoc>(d.toObject()));
    },
    async findById(id) {
      if (!oid(id)) return null;
      const d = await PartnerModel.findById(id).lean();
      return d === null ? null : toPartner(as<PartnerDoc>(d));
    },
    async list(q) {
      const filter: Record<string, unknown> = {};
      if (q.status) filter["status"] = q.status;
      if (q.profileType) filter["profileType"] = q.profileType;
      if (q.model) filter["models"] = q.model;
      if (q.q?.trim()) filter["name"] = new RegExp(escapeRegex(q.q.trim()), "i");
      const [docs, total] = await Promise.all([
        PartnerModel.find(filter as never)
          .sort({ updatedAt: -1 })
          .skip((q.page - 1) * q.pageSize)
          .limit(q.pageSize)
          .lean(),
        PartnerModel.countDocuments(filter as never),
      ]);
      return {
        items: docs.map((d) => toPartner(as<PartnerDoc>(d))),
        total,
        page: q.page,
        pageSize: q.pageSize,
      };
    },
    async listPublic() {
      return (
        await PartnerModel.find({
          status: "working",
          "agreement.status": "signed",
          listPublicly: true,
        })
          .sort({ name: 1 })
          .lean()
      ).map((d) => toPartner(as<PartnerDoc>(d)));
    },
    async countByStatus() {
      const out = Object.fromEntries(PARTNER_STATUSES.map((s) => [s, 0])) as Record<
        PartnerStatus,
        number
      >;
      const rows = await PartnerModel.aggregate<{ _id: PartnerStatus; n: number }>([
        { $group: { _id: "$status", n: { $sum: 1 } } },
      ]);
      for (const r of rows) out[r._id] = r.n;
      return out;
    },
    async edit(id, version, edit, now) {
      if (!oid(id)) return null;
      const set: Record<string, unknown> = { updatedAt: now };
      const unset: Record<string, 1> = {};
      for (const [k, v] of Object.entries(edit)) {
        if (k === "agreement") {
          set["agreement"] = v;
        } else if (v === null || v === undefined) unset[k] = 1;
        else set[k] = v;
      }
      const d = await PartnerModel.findOneAndUpdate(
        { _id: id, version },
        {
          $set: set,
          ...(Object.keys(unset).length > 0 ? { $unset: unset } : {}),
          $inc: { version: 1 },
        },
        { returnDocument: "after" },
      ).lean();
      return d === null ? null : toPartner(as<PartnerDoc>(d));
    },
    async addNote(id, note, now) {
      if (!oid(id)) return null;
      const d = await PartnerModel.findOneAndUpdate(
        { _id: id },
        { $push: { notes: note }, $set: { updatedAt: now }, $inc: { version: 1 } },
        { returnDocument: "after" },
      ).lean();
      return d === null ? null : toPartner(as<PartnerDoc>(d));
    },
    async remove(id) {
      if (!oid(id)) return false;
      return (await PartnerModel.deleteOne({ _id: id })).deletedCount === 1;
    },
  };
}
