import { Schema, model } from "mongoose";
import { MEMBERSHIP_STATUSES, ORGANISATION_STATUSES } from "./organisations.types.js";

/** Collections: organisations, organisation_members. Field meanings: docs/07-data-model.md. */
const opts = { versionKey: false, strict: "throw", timestamps: false } as const;

export const organisationSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    contactName: { type: String, required: true, trim: true, maxlength: 120 },
    contactEmail: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    courseSlugs: { type: [{ type: String, maxlength: 80 }], default: [] },
    managerIds: { type: [{ type: Schema.Types.ObjectId, ref: "User" }], default: [] },
    status: { type: String, enum: ORGANISATION_STATUSES, required: true, default: "active" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    createdAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  opts,
);
organisationSchema.index({ name: 1 });
organisationSchema.index({ managerIds: 1 });
export const OrganisationModel = model("Organisation", organisationSchema);

export const membershipSchema = new Schema(
  {
    organisationId: { type: Schema.Types.ObjectId, ref: "Organisation", required: true },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    name: { type: String, trim: true, maxlength: 120 },
    tokenHash: { type: String, required: true, maxlength: 64 },
    status: { type: String, enum: MEMBERSHIP_STATUSES, required: true, default: "invited" },
    invitedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User" },
    shareProgress: { type: Boolean },
    joinedAt: { type: Date },
    leftAt: { type: Date },
  },
  opts,
);
membershipSchema.index({ tokenHash: 1 }, { unique: true });
membershipSchema.index({ organisationId: 1, status: 1 });
membershipSchema.index({ userId: 1 });
// One live invitation or membership per address and organisation. Withdrawn and left rows do not count.
membershipSchema.index(
  { organisationId: 1, email: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ["invited", "joined"] } } },
);
// An invitation nobody answered is deleted 90 days after it expired. Joined and left rows are never touched.
membershipSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 90 * 24 * 3600, partialFilterExpression: { status: "invited" } },
);
export const MembershipModel = model("OrganisationMember", membershipSchema);
