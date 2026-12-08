import { Schema, model } from "mongoose";
import {
  CLOSED_REASONS,
  DOCUMENT_KINDS,
  DOCUMENT_STATUSES,
  MILESTONE_STATUSES,
  NOTE_KINDS,
  PROJECT_STATUSES,
  STAGES,
} from "./projects.types.js";
import { BUDGET_BANDS, TIMELINES } from "../leads/leads.schema.js";

/** Collections: clients, projects, project_documents, review_requests. Field meanings: docs/07-data-model.md. */
const opts = { versionKey: false, strict: "throw", timestamps: false } as const;
const objectId = (ref: string) => ({ type: Schema.Types.ObjectId, ref });

export const clientSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    contactName: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    phone: { type: String, trim: true, maxlength: 40 },
    sector: { type: String, trim: true, maxlength: 60 },
    sourceLeadId: { type: Schema.Types.ObjectId },
    createdBy: { ...objectId("User"), required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  opts,
);
clientSchema.index({ email: 1 });
clientSchema.index({ sourceLeadId: 1 }, { unique: true, sparse: true });
export const ClientModel = model("Client", clientSchema);

const milestoneSchema = new Schema(
  {
    id: { type: String, required: true, maxlength: 64 },
    title: { type: String, required: true, maxlength: 80 },
    amountRwf: { type: Number, required: true, min: 0 },
    dueOn: { type: String, maxlength: 10 },
    status: { type: String, enum: MILESTONE_STATUSES, required: true },
  },
  { _id: false, strict: "throw" },
);
const noteSchema = new Schema(
  {
    id: { type: String, required: true, maxlength: 64 },
    kind: { type: String, enum: NOTE_KINDS, required: true },
    text: { type: String, required: true, maxlength: 2000 },
    by: { ...objectId("User"), required: true },
    at: { type: Date, required: true },
  },
  { _id: false, strict: "throw" },
);
const historySchema = new Schema(
  {
    from: { type: String, enum: STAGES, required: true },
    to: { type: String, enum: STAGES, required: true },
    by: { ...objectId("User"), required: true },
    at: { type: Date, required: true },
    reason: { type: String, maxlength: 300 },
  },
  { _id: false, strict: "throw" },
);

export const projectSchema = new Schema(
  {
    clientId: { ...objectId("Client"), required: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    stage: { type: String, enum: STAGES, required: true, default: "intake" },
    status: { type: String, enum: PROJECT_STATUSES, required: true, default: "active" },
    closedReason: { type: String, enum: CLOSED_REASONS },
    closedAt: { type: Date },
    sourceLeadId: { type: Schema.Types.ObjectId },
    intake: {
      service: { type: String, required: true, maxlength: 100 },
      sector: { type: String, maxlength: 60 },
      currentProcess: { type: String, maxlength: 1000 },
      budgetBand: { type: String, enum: BUDGET_BANDS },
      timeline: { type: String, enum: TIMELINES },
      message: { type: String, default: "", maxlength: 2000 },
    },
    scope: {
      included: { type: [{ type: String, maxlength: 200 }], default: [] },
      excluded: { type: [{ type: String, maxlength: 200 }], default: [] },
    },
    estimate: {
      hours: { type: Number, min: 0 },
      internalCostRwf: { type: Number, min: 0 },
    },
    pricing: { quotedPriceRwf: { type: Number, min: 0 } },
    ownerId: objectId("User"),
    memberIds: { type: [objectId("User")], default: [] },
    internPlacementIds: { type: [{ type: String, maxlength: 40 }], default: [] },
    organisationId: { type: Schema.Types.ObjectId },
    milestones: { type: [milestoneSchema], default: [] },
    notes: { type: [noteSchema], default: [] },
    stageHistory: { type: [historySchema], default: [] },
    handoverAt: { type: Date },
    reviewReminderAt: { type: Date },
    review: {
      rating: { type: Number, min: 1, max: 5 },
      comment: { type: String, maxlength: 1000 },
      wouldRecommend: { type: Boolean },
      submittedAt: { type: Date },
    },
    version: { type: Number, required: true, default: 1 },
    createdBy: { ...objectId("User"), required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  opts,
);
// One project per lead: this index is what makes converting twice, even at the same instant, safe.
projectSchema.index({ sourceLeadId: 1 }, { unique: true, sparse: true });
projectSchema.index({ stage: 1, updatedAt: -1 });
projectSchema.index({ clientId: 1 });
projectSchema.index({ stage: 1, status: 1, handoverAt: 1 });
export const ProjectModel = model("Project", projectSchema);

export const projectDocumentSchema = new Schema(
  {
    projectId: { ...objectId("Project"), required: true },
    kind: { type: String, enum: DOCUMENT_KINDS, required: true },
    fileName: { type: String, required: true, maxlength: 100 },
    format: { type: String, enum: ["pdf", "docx"], required: true },
    size: { type: Number, required: true, min: 1 },
    status: { type: String, enum: DOCUMENT_STATUSES, required: true, default: "draft" },
    sentAt: { type: Date },
    signedAt: { type: Date },
    signedByName: { type: String, maxlength: 120 },
    signedOn: { type: String, maxlength: 10 },
    storage: { type: String, enum: ["bucket", "database"], required: true },
    /** Only when storage is "database". Never selected by default. */
    data: { type: Buffer, select: false },
    uploadedBy: { ...objectId("User"), required: true },
    createdAt: { type: Date, required: true },
  },
  opts,
);
projectDocumentSchema.index({ projectId: 1, createdAt: 1 });
export const ProjectDocumentModel = model("ProjectDocument", projectDocumentSchema);

export const reviewRequestSchema = new Schema(
  {
    projectId: { ...objectId("Project"), required: true },
    tokenHash: { type: String, required: true, maxlength: 64 },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date },
    createdAt: { type: Date, required: true },
  },
  opts,
);
reviewRequestSchema.index({ tokenHash: 1 }, { unique: true });
reviewRequestSchema.index({ projectId: 1 });
// Spent and expired links are removed a month after they stop working. The answer lives on the project.
reviewRequestSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 30 * 24 * 3600 });
export const ReviewRequestModel = model("ReviewRequest", reviewRequestSchema);
