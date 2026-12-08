import { Schema, model } from "mongoose";
import { AGE_BRACKETS, BUDGET_BANDS, LEAD_KINDS, TIMELINES } from "./leads.schema.js";
import type { BudgetBand, LeadKind, Timeline } from "./leads.schema.js";

export interface NewLead {
  kind: LeadKind;
  fullName: string;
  email: string;
  phone?: string | undefined;
  organization?: string | undefined;
  message?: string | undefined;
  service?: string | undefined;
  budget?: string | undefined;
  /** Deeper intake for service requests (Sprint 9, B4). */
  sector?: string | undefined;
  currentProcess?: string | undefined;
  budgetBand?: BudgetBand | undefined;
  timeline?: Timeline | undefined;
  partnerType?: string | undefined;
  interest?: string | undefined;
  ageBracket?: (typeof AGE_BRACKETS)[number] | undefined;
  guardianContact?: string | undefined;
  consent: { privacyNoticeVersion: string; acceptedAt: Date };
  /** Record is deleted automatically after this date (TTL index). Data minimisation by design. */
  retainUntil: Date;
}

/** Pipeline: new -> contacted -> qualified -> converted. `closed` = no further action, `spam` = junk. */
export const LEAD_STATUSES = [
  "new",
  "contacted",
  "qualified",
  "converted",
  "closed",
  "spam",
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export const LEAD_PRIORITIES = ["low", "normal", "high"] as const;
export type LeadPriority = (typeof LEAD_PRIORITIES)[number];

export interface LeadNote {
  id: string;
  at: Date;
  /** Staff user id. Notes are internal and never shown to the person who sent the lead. */
  by: string;
  text: string;
}

/**
 * Staff judged the request to be outside what MDL can do well (proposal section 11: specialist work goes to
 * qualified partners or is declined). The reason is internal; the sender only ever gets a fixed polite reply.
 */
export interface BeyondCompetence {
  reason: string;
  at: Date;
  by: string;
  /** Set once the fixed reply has gone out, so a second click never sends a second mail. */
  repliedAt?: Date | undefined;
}

/** A stored lead as staff see it. */
export interface Lead extends NewLead {
  id: string;
  status: LeadStatus;
  priority: LeadPriority;
  beyondCompetence?: BeyondCompetence | undefined;
  /** The project this request became (Sprint 9, B1). Absent until converted. */
  projectId?: string | undefined;
  assignedTo?: string | undefined;
  tags: string[];
  followUpAt?: Date | undefined;
  notes: LeadNote[];
  statusChangedAt?: Date | undefined;
  createdAt: Date;
}

const noteSchema = new Schema(
  {
    at: { type: Date, required: true },
    by: { type: Schema.Types.ObjectId, required: true },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
  },
  { versionKey: false },
);

const leadSchema = new Schema(
  {
    kind: { type: String, enum: LEAD_KINDS, required: true },
    fullName: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    phone: { type: String, trim: true, maxlength: 20 },
    organization: { type: String, trim: true, maxlength: 120 },
    message: { type: String, trim: true, maxlength: 2000 },
    service: { type: String, trim: true, maxlength: 100 },
    budget: { type: String, trim: true, maxlength: 50 },
    sector: { type: String, trim: true, maxlength: 60 },
    currentProcess: { type: String, trim: true, maxlength: 1000 },
    budgetBand: { type: String, enum: BUDGET_BANDS },
    timeline: { type: String, enum: TIMELINES },
    partnerType: { type: String, trim: true, maxlength: 60 },
    interest: { type: String, trim: true, maxlength: 100 },
    ageBracket: { type: String, enum: AGE_BRACKETS },
    guardianContact: { type: String, trim: true, maxlength: 150 },
    consent: {
      privacyNoticeVersion: { type: String, required: true, maxlength: 20 },
      acceptedAt: { type: Date, required: true },
    },
    status: { type: String, enum: LEAD_STATUSES, default: "new" },
    beyondCompetence: {
      reason: { type: String, trim: true, maxlength: 300 },
      at: { type: Date },
      by: { type: Schema.Types.ObjectId },
      repliedAt: { type: Date },
    },
    projectId: { type: Schema.Types.ObjectId },
    priority: { type: String, enum: LEAD_PRIORITIES, default: "normal" },
    assignedTo: { type: Schema.Types.ObjectId },
    tags: {
      type: [{ type: String, trim: true, lowercase: true, maxlength: 30 }],
      default: [],
      validate: (v: string[]) => v.length <= 10,
    },
    followUpAt: { type: Date },
    notes: { type: [noteSchema], default: [] },
    statusChangedAt: { type: Date },
    retainUntil: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false },
);

leadSchema.index({ createdAt: -1 });
leadSchema.index({ kind: 1, status: 1, createdAt: -1 });
leadSchema.index({ email: 1, createdAt: -1 });
leadSchema.index({ status: 1, followUpAt: 1 });
leadSchema.index({ assignedTo: 1, status: 1 });
// expireAfterSeconds: 0 means "delete at the time stored in retainUntil".
leadSchema.index({ retainUntil: 1 }, { expireAfterSeconds: 0 });

export const LeadModel = model("Lead", leadSchema);
