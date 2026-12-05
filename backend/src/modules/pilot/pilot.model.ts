import { Schema, model } from "mongoose";
import { INVITE_STATUSES } from "./pilot.types.js";

const inviteSchema = new Schema(
  {
    code: { type: String, required: true, uppercase: true, minlength: 6, maxlength: 12 },
    label: { type: String, required: true, maxlength: 80 },
    email: { type: String, lowercase: true, maxlength: 254 },
    status: { type: String, enum: INVITE_STATUSES, default: "active" },
    createdBy: { type: Schema.Types.ObjectId, required: true },
    expiresAt: { type: Date },
    claimedAt: { type: Date },
    usedBy: { type: Schema.Types.ObjectId },
    usedAt: { type: Date },
    mailedAt: { type: Date },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false, strict: "throw" },
);
inviteSchema.index({ code: 1 }, { unique: true });
inviteSchema.index({ status: 1, createdAt: -1 });
inviteSchema.index({ usedBy: 1 }, { sparse: true });
export const PilotInviteModel = model("PilotInvite", inviteSchema);
