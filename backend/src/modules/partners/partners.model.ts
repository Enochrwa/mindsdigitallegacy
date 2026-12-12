import { Schema, model } from "mongoose";
import {
  AGREEMENT_STATUSES,
  COLLABORATION_MODELS,
  PARTNER_NOTE_KINDS,
  PARTNER_STATUSES,
  PROFILE_TYPES,
} from "./partners.types.js";

/** Collection: partners. Field meanings: docs/07-data-model.md. */
export const partnerSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    profileType: { type: String, enum: PROFILE_TYPES, required: true },
    models: { type: [{ type: String, enum: COLLABORATION_MODELS }], default: [] },
    status: { type: String, enum: PARTNER_STATUSES, required: true, default: "prospect" },
    contactName: { type: String, trim: true, maxlength: 120 },
    contactEmail: { type: String, trim: true, lowercase: true, maxlength: 200 },
    agreement: {
      status: { type: String, enum: AGREEMENT_STATUSES, required: true, default: "none" },
      signedOn: { type: String, maxlength: 10 },
      signedByName: { type: String, maxlength: 120 },
      reference: { type: String, maxlength: 200 },
      updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
      updatedAt: { type: Date },
    },
    publicBlurb: { type: String, trim: true, maxlength: 400 },
    listPublicly: { type: Boolean, required: true, default: false },
    leadIds: { type: [{ type: Schema.Types.ObjectId, ref: "Lead" }], default: [] },
    notes: {
      type: [
        new Schema(
          {
            id: { type: String, required: true },
            kind: { type: String, enum: PARTNER_NOTE_KINDS, required: true },
            text: { type: String, required: true, maxlength: 1000 },
            by: { type: Schema.Types.ObjectId, ref: "User", required: true },
            at: { type: Date, required: true },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    version: { type: Number, required: true, default: 1 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  { versionKey: false, strict: "throw", timestamps: false },
);
partnerSchema.index({ status: 1, updatedAt: -1 });
partnerSchema.index({ name: 1 });
export const PartnerModel = model("Partner", partnerSchema);
