import { Schema, model } from "mongoose";
import { CASE_STUDY_STATUSES, CONSENT_METHODS } from "./casestudies.types.js";

/** Collection: case_studies. Field meanings: docs/07-data-model.md. */
export const caseStudySchema = new Schema(
  {
    slug: { type: String, required: true, match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/, maxlength: 70 },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    sector: { type: String, required: true, trim: true, maxlength: 60 },
    summary: { type: String, default: "", trim: true, maxlength: 300 },
    challenge: { type: String, trim: true, maxlength: 1500 },
    approach: { type: String, trim: true, maxlength: 1500 },
    result: { type: String, trim: true, maxlength: 1000 },
    evidenceUrl: { type: String, trim: true, maxlength: 300 },
    clientName: { type: String, trim: true, maxlength: 120 },
    projectId: { type: Schema.Types.ObjectId, ref: "Project" },
    consent: {
      givenBy: { type: String, maxlength: 100 },
      givenOn: { type: String, maxlength: 10 },
      method: { type: String, enum: CONSENT_METHODS },
      reference: { type: String, maxlength: 200 },
      allowsClientName: { type: Boolean },
      recordedBy: { type: Schema.Types.ObjectId, ref: "User" },
      recordedAt: { type: Date },
      withdrawnAt: { type: Date },
    },
    status: { type: String, enum: CASE_STUDY_STATUSES, required: true, default: "draft" },
    publishedAt: { type: Date },
    version: { type: Number, required: true, default: 1 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { versionKey: false, strict: "throw", timestamps: false },
);
caseStudySchema.index({ slug: 1 }, { unique: true });
caseStudySchema.index({ status: 1, publishedAt: -1 });
export const CaseStudyModel = model("CaseStudy", caseStudySchema);
