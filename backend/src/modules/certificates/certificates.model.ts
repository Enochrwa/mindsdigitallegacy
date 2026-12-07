import { Schema, model } from "mongoose";

/** Collection: certificates. Field meanings: docs/07-data-model.md. */
export const certificateSchema = new Schema(
  {
    publicId: { type: String, required: true, match: /^[A-Za-z0-9_-]{22}$/ },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    courseId: { type: Schema.Types.ObjectId, ref: "Course", required: true },
    learnerName: { type: String, required: true, maxlength: 120 },
    courseTitle: { type: String, required: true, maxlength: 100 },
    competencies: { type: [{ type: String, maxlength: 120 }], default: [] },
    issuedAt: { type: Date, required: true },
    hidden: { type: Boolean, default: false },
    revokedAt: { type: Date },
    revokedBy: { type: Schema.Types.ObjectId, ref: "User" },
    revokeReason: { type: String, maxlength: 300 },
  },
  { versionKey: false, strict: "throw", timestamps: false },
);
certificateSchema.index({ publicId: 1 }, { unique: true });
certificateSchema.index({ userId: 1, courseId: 1 }, { unique: true });
certificateSchema.index({ issuedAt: -1 });

export const CertificateModel = model("Certificate", certificateSchema);
