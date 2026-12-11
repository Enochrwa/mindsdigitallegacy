import { Types, trusted } from "mongoose";
import { escapeRegex } from "../../core/page.js";
import {
  ClientModel,
  ProjectDocumentModel,
  ProjectModel,
  ReviewRequestModel,
} from "./projects.model.js";
import { STAGES } from "./projects.types.js";
import type {
  Client,
  ClientRepository,
  Project,
  ProjectDocument,
  ProjectDocumentRepository,
  ProjectRepository,
  ReviewRequest,
  ReviewRequestRepository,
  Stage,
} from "./projects.types.js";

type Id = { toString(): string };
const oid = (v: string): boolean => Types.ObjectId.isValid(v);
const str = (v: Id): string => v.toString();
const isDup = (e: unknown): boolean =>
  typeof e === "object" && e !== null && "code" in e && e.code === 11000;
const opt = <T>(v: T | null | undefined): T | undefined => v ?? undefined;

interface ClientDoc {
  _id: Id;
  name: string;
  contactName: string;
  email: string;
  phone?: string | null;
  sector?: string | null;
  sourceLeadId?: Id | null;
  createdBy: Id;
  createdAt: Date;
  updatedAt: Date;
}

interface ProjectDoc {
  _id: Id;
  clientId: Id;
  title: string;
  stage: Project["stage"];
  status: Project["status"];
  closedReason?: Project["closedReason"] | null;
  closedAt?: Date | null;
  sourceLeadId?: Id | null;
  intake: {
    service: string;
    sector?: string | null;
    currentProcess?: string | null;
    budgetBand?: Project["intake"]["budgetBand"] | null;
    timeline?: Project["intake"]["timeline"] | null;
    message?: string | null;
  };
  scope?: { included?: string[]; excluded?: string[] } | null;
  estimate?: { hours?: number | null; internalCostRwf?: number | null } | null;
  pricing?: { quotedPriceRwf?: number | null } | null;
  ownerId?: Id | null;
  memberIds?: Id[];
  internPlacementIds?: string[];
  organisationId?: Id | null;
  milestones?: {
    id: string;
    title: string;
    amountRwf: number;
    dueOn?: string | null;
    status: Project["milestones"][number]["status"];
  }[];
  notes?: { id: string; kind: Project["notes"][number]["kind"]; text: string; by: Id; at: Date }[];
  stageHistory?: {
    from: Project["stage"];
    to: Project["stage"];
    by: Id;
    at: Date;
    reason?: string | null;
  }[];
  handoverAt?: Date | null;
  reviewReminderAt?: Date | null;
  review?: {
    rating?: number | null;
    comment?: string | null;
    wouldRecommend?: boolean | null;
    submittedAt?: Date | null;
  } | null;
  version: number;
  createdBy: Id;
  createdAt: Date;
  updatedAt: Date;
}

interface DocumentDoc {
  _id: Id;
  projectId: Id;
  kind: ProjectDocument["kind"];
  fileName: string;
  format: ProjectDocument["format"];
  size: number;
  status: ProjectDocument["status"];
  sentAt?: Date | null;
  signedAt?: Date | null;
  signedByName?: string | null;
  signedOn?: string | null;
  storage: ProjectDocument["storage"];
  data?: Uint8Array | null;
  uploadedBy: Id;
  createdAt: Date;
}

interface ReviewRequestDoc {
  _id: Id;
  projectId: Id;
  tokenHash: string;
  expiresAt: Date;
  usedAt?: Date | null;
  createdAt: Date;
}

const toClient = (d: ClientDoc): Client => ({
  id: str(d._id),
  name: d.name,
  contactName: d.contactName,
  email: d.email,
  phone: opt(d.phone),
  sector: opt(d.sector),
  sourceLeadId: d.sourceLeadId ? str(d.sourceLeadId) : undefined,
  createdBy: str(d.createdBy),
  createdAt: d.createdAt,
  updatedAt: d.updatedAt,
});

const toProject = (d: ProjectDoc): Project => ({
  id: str(d._id),
  clientId: str(d.clientId),
  title: d.title,
  stage: d.stage,
  status: d.status,
  closedReason: opt(d.closedReason),
  closedAt: opt(d.closedAt),
  sourceLeadId: d.sourceLeadId ? str(d.sourceLeadId) : undefined,
  intake: {
    service: d.intake.service,
    sector: opt(d.intake.sector),
    currentProcess: opt(d.intake.currentProcess),
    budgetBand: opt(d.intake.budgetBand),
    timeline: opt(d.intake.timeline),
    message: d.intake.message ?? "",
  },
  scope: { included: d.scope?.included ?? [], excluded: d.scope?.excluded ?? [] },
  estimate: { hours: opt(d.estimate?.hours), internalCostRwf: opt(d.estimate?.internalCostRwf) },
  pricing: { quotedPriceRwf: opt(d.pricing?.quotedPriceRwf) },
  ownerId: d.ownerId ? str(d.ownerId) : undefined,
  memberIds: (d.memberIds ?? []).map(str),
  internPlacementIds: d.internPlacementIds ?? [],
  organisationId: d.organisationId ? str(d.organisationId) : undefined,
  milestones: (d.milestones ?? []).map((m) => ({
    id: m.id,
    title: m.title,
    amountRwf: m.amountRwf,
    dueOn: opt(m.dueOn),
    status: m.status,
  })),
  notes: (d.notes ?? []).map((n) => ({
    id: n.id,
    kind: n.kind,
    text: n.text,
    by: str(n.by),
    at: n.at,
  })),
  stageHistory: (d.stageHistory ?? []).map((h) => ({
    from: h.from,
    to: h.to,
    by: str(h.by),
    at: h.at,
    reason: opt(h.reason),
  })),
  handoverAt: opt(d.handoverAt),
  reviewReminderAt: opt(d.reviewReminderAt),
  review:
    d.review?.rating && d.review.submittedAt
      ? {
          rating: d.review.rating,
          comment: opt(d.review.comment),
          wouldRecommend: opt(d.review.wouldRecommend),
          submittedAt: d.review.submittedAt,
        }
      : undefined,
  version: d.version,
  createdBy: str(d.createdBy),
  createdAt: d.createdAt,
  updatedAt: d.updatedAt,
});

const toDocument = (d: DocumentDoc): ProjectDocument => ({
  id: str(d._id),
  projectId: str(d.projectId),
  kind: d.kind,
  fileName: d.fileName,
  format: d.format,
  size: d.size,
  status: d.status,
  sentAt: opt(d.sentAt),
  signedAt: opt(d.signedAt),
  signedByName: opt(d.signedByName),
  signedOn: opt(d.signedOn),
  storage: d.storage,
  uploadedBy: str(d.uploadedBy),
  createdAt: d.createdAt,
});

const toReviewRequest = (d: ReviewRequestDoc): ReviewRequest => ({
  id: str(d._id),
  projectId: str(d.projectId),
  tokenHash: d.tokenHash,
  expiresAt: d.expiresAt,
  usedAt: opt(d.usedAt),
  createdAt: d.createdAt,
});

/** Mongoose's inferred lean type is wider than ours; these are the shapes the schemas above store. */
const as = <T>(d: unknown): T => d as T;

export function createMongoClientRepository(): ClientRepository {
  return {
    async create(input, now) {
      const d = await ClientModel.create({ ...input, createdAt: now, updatedAt: now });
      return toClient(as<ClientDoc>(d.toObject()));
    },
    async findById(id) {
      if (!oid(id)) return null;
      const d = await ClientModel.findById(id).lean();
      return d === null ? null : toClient(as<ClientDoc>(d));
    },
    async findByEmail(email) {
      const d = await ClientModel.findOne({ email: email.trim().toLowerCase() })
        .sort({ createdAt: 1 })
        .lean();
      return d === null ? null : toClient(as<ClientDoc>(d));
    },
    async findMany(ids) {
      const valid = ids.filter(oid);
      if (valid.length === 0) return [];
      return (await ClientModel.find({ _id: trusted({ $in: valid }) } as never).lean()).map(
        toClient,
      );
    },
    async remove(id) {
      if (!oid(id)) return false;
      return (await ClientModel.deleteOne({ _id: id })).deletedCount === 1;
    },
  };
}

export function createMongoProjectRepository(): ProjectRepository {
  const one = async (filter: Record<string, unknown>): Promise<Project | null> => {
    const d = await ProjectModel.findOne(filter as never).lean();
    return d === null ? null : toProject(as<ProjectDoc>(d));
  };
  return {
    async createFromLead(input, now) {
      try {
        const d = await ProjectModel.create({
          clientId: input.clientId,
          title: input.title,
          sourceLeadId: input.sourceLeadId,
          intake: input.intake,
          createdBy: input.createdBy,
          stage: "intake",
          status: "active",
          version: 1,
          createdAt: now,
          updatedAt: now,
        });
        return { project: toProject(as<ProjectDoc>(d.toObject())), created: true };
      } catch (e) {
        if (!isDup(e)) throw e;
        const existing = await one({ sourceLeadId: input.sourceLeadId });
        if (existing === null) throw e;
        return { project: existing, created: false };
      }
    },
    findById: (id) => (oid(id) ? one({ _id: id }) : Promise.resolve(null)),
    findBySourceLead: (leadId) =>
      oid(leadId) ? one({ sourceLeadId: leadId }) : Promise.resolve(null),
    async list(q) {
      const filter: Record<string, unknown> = {};
      if (q.stage) filter["stage"] = q.stage;
      if (q.status) filter["status"] = q.status;
      if (q.clientId && oid(q.clientId)) filter["clientId"] = q.clientId;
      if (q.ownerId && oid(q.ownerId)) filter["ownerId"] = q.ownerId;
      if (q.q?.trim()) filter["title"] = new RegExp(escapeRegex(q.q.trim()), "i");
      const [docs, total] = await Promise.all([
        ProjectModel.find(filter as never)
          .sort({ updatedAt: -1 })
          .skip((q.page - 1) * q.pageSize)
          .limit(q.pageSize)
          .lean(),
        ProjectModel.countDocuments(filter as never),
      ]);
      return {
        items: docs.map((d) => toProject(as<ProjectDoc>(d))),
        total,
        page: q.page,
        pageSize: q.pageSize,
      };
    },
    async countByStage() {
      const rows = await ProjectModel.aggregate<{ _id: Stage; n: number }>([
        { $group: { _id: "$stage", n: { $sum: 1 } } },
      ]);
      const out = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<Stage, number>;
      for (const r of rows) out[r._id] = r.n;
      return out;
    },
    async edit(id, version, edit, now) {
      if (!oid(id)) return null;
      const set: Record<string, unknown> = { updatedAt: now };
      const unset: Record<string, 1> = {};
      const assign = (k: string, v: unknown): void => {
        if (v === undefined || v === null) unset[k] = 1;
        else set[k] = v;
      };
      if (edit.title !== undefined) set["title"] = edit.title;
      if (edit.status !== undefined) set["status"] = edit.status;
      if (edit.scope !== undefined) set["scope"] = edit.scope;
      if (edit.estimate !== undefined) {
        assign("estimate.hours", edit.estimate.hours);
        assign("estimate.internalCostRwf", edit.estimate.internalCostRwf);
      }
      if (edit.pricing !== undefined) assign("pricing.quotedPriceRwf", edit.pricing.quotedPriceRwf);
      if (edit.ownerId !== undefined) assign("ownerId", edit.ownerId);
      if (edit.memberIds !== undefined) set["memberIds"] = edit.memberIds;
      if (edit.internPlacementIds !== undefined)
        set["internPlacementIds"] = edit.internPlacementIds;
      if (edit.organisationId !== undefined) assign("organisationId", edit.organisationId);
      if (edit.milestones !== undefined) set["milestones"] = edit.milestones;
      const d = await ProjectModel.findOneAndUpdate(
        { _id: id, version },
        {
          $set: set,
          ...(Object.keys(unset).length > 0 ? { $unset: unset } : {}),
          $inc: { version: 1 },
        },
        { returnDocument: "after" },
      ).lean();
      return d === null ? null : toProject(as<ProjectDoc>(d));
    },
    async moveStage(id, from, change, patch) {
      if (!oid(id)) return null;
      const d = await ProjectModel.findOneAndUpdate(
        { _id: id, stage: from },
        {
          $set: {
            stage: change.to,
            updatedAt: change.at,
            ...(patch.closedReason
              ? { closedReason: patch.closedReason, closedAt: change.at }
              : {}),
            ...(patch.handoverAt ? { handoverAt: patch.handoverAt } : {}),
          },
          $push: { stageHistory: change },
          $inc: { version: 1 },
        },
        { returnDocument: "after" },
      ).lean();
      return d === null ? null : toProject(as<ProjectDoc>(d));
    },
    async addNote(id, note, now) {
      if (!oid(id)) return null;
      const d = await ProjectModel.findOneAndUpdate(
        { _id: id },
        { $push: { notes: note }, $set: { updatedAt: now } },
        { returnDocument: "after" },
      ).lean();
      return d === null ? null : toProject(as<ProjectDoc>(d));
    },
    async setReview(id, review, now) {
      if (!oid(id)) return null;
      const d = await ProjectModel.findOneAndUpdate(
        { _id: id, "review.rating": trusted({ $exists: false }) } as never,
        { $set: { review, updatedAt: now } },
        { returnDocument: "after" },
      ).lean();
      return d === null ? null : toProject(as<ProjectDoc>(d));
    },
    async claimReviewReminder(id, now) {
      if (!oid(id)) return false;
      const r = await ProjectModel.updateOne(
        { _id: id, reviewReminderAt: trusted({ $exists: false }) } as never,
        { $set: { reviewReminderAt: now } },
      );
      return r.modifiedCount === 1;
    },
    async listByClient(clientId) {
      if (!oid(clientId)) return [];
      return (await ProjectModel.find({ clientId }).lean()).map((d) =>
        toProject(as<ProjectDoc>(d)),
      );
    },
    async removeByClient(clientId) {
      if (!oid(clientId)) return 0;
      return (await ProjectModel.deleteMany({ clientId })).deletedCount;
    },
    async dueForReviewReminder(before, limit) {
      const docs = await ProjectModel.find({
        stage: trusted({ $in: ["handover", "support"] }),
        status: "active",
        handoverAt: trusted({ $lte: before }),
        "review.rating": trusted({ $exists: false }),
        reviewReminderAt: trusted({ $exists: false }),
      } as never)
        .sort({ handoverAt: 1 })
        .limit(limit)
        .lean();
      return docs.map((d) => toProject(as<ProjectDoc>(d)));
    },
  };
}

export function createMongoProjectDocumentRepository(): ProjectDocumentRepository {
  return {
    async create(input, bytes, now) {
      const d = await ProjectDocumentModel.create({
        ...input,
        status: "draft",
        createdAt: now,
        ...(bytes === undefined ? {} : { data: bytes }),
      });
      return toDocument(as<DocumentDoc>(d.toObject()));
    },
    async findById(id) {
      if (!oid(id)) return null;
      const d = await ProjectDocumentModel.findById(id).lean();
      return d === null ? null : toDocument(as<DocumentDoc>(d));
    },
    async listForProject(projectId) {
      if (!oid(projectId)) return [];
      return (await ProjectDocumentModel.find({ projectId }).sort({ createdAt: 1 }).lean()).map(
        (d) => toDocument(as<DocumentDoc>(d)),
      );
    },
    async bytes(id) {
      if (!oid(id)) return null;
      // Not `.lean()`: a lean read returns a BSON Binary, which Buffer.from turns into an empty buffer.
      const d = await ProjectDocumentModel.findById(id).select("+data");
      return d?.data ? Buffer.from(d.data) : null;
    },
    async setStatus(id, from, to, patch) {
      if (!oid(id)) return null;
      const d = await ProjectDocumentModel.findOneAndUpdate(
        { _id: id, status: from },
        { $set: { status: to, ...patch } },
        { returnDocument: "after" },
      ).lean();
      return d === null ? null : toDocument(as<DocumentDoc>(d));
    },
    async remove(id) {
      if (!oid(id)) return false;
      const r = await ProjectDocumentModel.deleteOne({
        _id: id,
        status: trusted({ $ne: "signed" }),
      } as never);
      return r.deletedCount === 1;
    },
    async removeForProject(projectId) {
      if (!oid(projectId)) return 0;
      return (await ProjectDocumentModel.deleteMany({ projectId })).deletedCount;
    },
    async hasSignedAgreement(projectId) {
      if (!oid(projectId)) return false;
      return (
        (await ProjectDocumentModel.exists({ projectId, kind: "agreement", status: "signed" })) !==
        null
      );
    },
  };
}

export function createMongoReviewRequestRepository(): ReviewRequestRepository {
  return {
    async create(input, now) {
      const d = await ReviewRequestModel.create({ ...input, createdAt: now });
      return toReviewRequest(as<ReviewRequestDoc>(d.toObject()));
    },
    async expireOpen(projectId, now) {
      if (!oid(projectId)) return;
      await ReviewRequestModel.updateMany(
        { projectId, usedAt: trusted({ $exists: false }) } as never,
        { $set: { expiresAt: now } },
      );
    },
    async findByHash(tokenHash) {
      const d = await ReviewRequestModel.findOne({ tokenHash }).lean();
      return d === null ? null : toReviewRequest(as<ReviewRequestDoc>(d));
    },
    async consume(tokenHash, now) {
      const d = await ReviewRequestModel.findOneAndUpdate(
        {
          tokenHash,
          usedAt: trusted({ $exists: false }),
          expiresAt: trusted({ $gt: now }),
        } as never,
        { $set: { usedAt: now } },
        { returnDocument: "after" },
      ).lean();
      return d === null ? null : toReviewRequest(as<ReviewRequestDoc>(d));
    },
    async release(id) {
      if (!oid(id)) return;
      await ReviewRequestModel.updateOne({ _id: id }, { $unset: { usedAt: 1 } });
    },
    async removeForProject(projectId) {
      if (!oid(projectId)) return;
      await ReviewRequestModel.deleteMany({ projectId });
    },
  };
}
