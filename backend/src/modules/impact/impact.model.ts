import { Schema, model } from "mongoose";
import { ENTRY_KINDS } from "./impact.types.js";

/** Collection: impact_entries. Staff-typed "time or cost saved" claims. Field meanings: docs/07-data-model.md. */
export const impactEntrySchema = new Schema(
  {
    kind: { type: String, enum: ENTRY_KINDS, required: true },
    amount: { type: Number, required: true, min: 0 },
    description: { type: String, required: true, trim: true, maxlength: 300 },
    basis: { type: String, required: true, trim: true, maxlength: 500 },
    projectId: { type: Schema.Types.ObjectId, ref: "Project" },
    recordedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    recordedAt: { type: Date, required: true },
  },
  { versionKey: false, strict: "throw", timestamps: false },
);
impactEntrySchema.index({ recordedAt: -1 });
export const ImpactEntryModel = model("ImpactEntry", impactEntrySchema);
