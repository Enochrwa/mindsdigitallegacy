import { Types } from "mongoose";
import { ImpactEntryModel } from "./impact.model.js";
import type { ImpactEntry, ImpactEntryRepository } from "./impact.types.js";

interface Doc {
  _id: { toString(): string };
  kind: ImpactEntry["kind"];
  amount: number;
  description: string;
  basis: string;
  projectId?: { toString(): string } | null;
  recordedBy: { toString(): string };
  recordedAt: Date;
}
const to = (d: Doc): ImpactEntry => ({
  id: d._id.toString(),
  kind: d.kind,
  amount: d.amount,
  description: d.description,
  basis: d.basis,
  projectId: d.projectId ? d.projectId.toString() : undefined,
  recordedBy: d.recordedBy.toString(),
  recordedAt: d.recordedAt,
});

export function createMongoImpactEntryRepository(): ImpactEntryRepository {
  return {
    async create(input, now) {
      const d = await ImpactEntryModel.create({ ...input, recordedAt: now });
      return to(d.toObject());
    },
    async list({ page, pageSize }) {
      const [docs, total] = await Promise.all([
        ImpactEntryModel.find()
          .sort({ recordedAt: -1 })
          .skip((page - 1) * pageSize)
          .limit(pageSize)
          .lean(),
        ImpactEntryModel.countDocuments(),
      ]);
      return { items: docs.map((d) => to(d as unknown as Doc)), total, page, pageSize };
    },
    async all(limit) {
      return (await ImpactEntryModel.find().sort({ recordedAt: -1 }).limit(limit).lean()).map((d) =>
        to(d as unknown as Doc),
      );
    },
    async remove(id) {
      if (!Types.ObjectId.isValid(id)) return false;
      return (await ImpactEntryModel.deleteOne({ _id: id })).deletedCount === 1;
    },
  };
}
