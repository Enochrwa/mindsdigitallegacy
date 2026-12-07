import { Schema, model } from "mongoose";

/** Collection: instructoragreements. One row per recorded acceptance; a version is recorded once per person. */
export const agreementSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    version: { type: String, required: true, match: /^[A-Za-z0-9._-]{1,32}$/ },
    acceptedAt: { type: Date, required: true },
    recordedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    note: { type: String, maxlength: 200 },
    createdAt: { type: Date, required: true },
  },
  { versionKey: false, strict: "throw", timestamps: false },
);
agreementSchema.index({ userId: 1, version: 1 }, { unique: true });

export const AgreementModel = model("InstructorAgreement", agreementSchema);
