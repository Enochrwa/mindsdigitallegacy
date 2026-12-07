import { Schema, model } from "mongoose";
import {
  ACCOUNT_CATEGORIES,
  LANGUAGES,
  defaultPrivacy,
  ROLES,
  SKILL_LEVELS,
  SHAREABLE_FIELDS,
  VISIBILITIES,
} from "./users.types.js";

/** `passwordHash` is never selected by default; repositories opt in explicitly. */
const consentSchema = new Schema(
  {
    type: { type: String, enum: ["service", "marketing"], required: true },
    noticeVersion: { type: String, required: true, maxlength: 20 },
    at: { type: Date, required: true },
    withdrawnAt: { type: Date },
  },
  { _id: false },
);

const showShape = Object.fromEntries(
  SHAREABLE_FIELDS.map((f) => [f, { type: Boolean, default: defaultPrivacy(false).show[f] }]),
);

export const userSchema = new Schema(
  {
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    emailVerifiedAt: { type: Date },
    // Empty means "no password": the person signs in with a provider (Google, GitHub...) and may add one later.
    passwordHash: { type: String, default: "", select: false },
    displayName: { type: String, required: true, trim: true, maxlength: 100 },
    username: { type: String, trim: true, lowercase: true, minlength: 3, maxlength: 30 },
    phone: { type: String, trim: true, maxlength: 20 },
    country: { type: String, uppercase: true, minlength: 2, maxlength: 2 },
    language: { type: String, enum: LANGUAGES, default: "en" },
    timeZone: { type: String, maxlength: 60, default: "Africa/Kigali" },
    city: { type: String, trim: true, maxlength: 80 },
    organization: { type: String, trim: true, maxlength: 100 },
    bio: { type: String, trim: true, maxlength: 500 },
    skills: { type: [{ type: String, maxlength: 40 }], default: [] },
    interests: { type: [{ type: String, maxlength: 40 }], default: [] },
    skillLevel: { type: String, enum: SKILL_LEVELS },
    learningGoal: { type: String, trim: true, maxlength: 200 },
    categories: { type: [{ type: String, enum: ACCOUNT_CATEGORIES }], default: [] },
    privacy: {
      visibility: { type: String, enum: VISIBILITIES, default: "members" },
      discoverable: { type: Boolean, default: false },
      showOnlineStatus: { type: Boolean, default: false },
      show: showShape,
    },
    notifications: {
      email: { type: Boolean, default: true },
      inApp: { type: Boolean, default: true },
      push: { type: Boolean, default: false },
    },
    avatar: {
      contentType: { type: String, enum: ["image/png", "image/jpeg", "image/webp"] },
      updatedAt: { type: Date },
    },
    deactivatedAt: { type: Date },
    pendingEmail: {
      email: { type: String, trim: true, lowercase: true, maxlength: 254 },
      tokenHash: { type: String, maxlength: 80 },
      expiresAt: { type: Date },
    },
    roles: { type: [{ type: String, enum: ROLES }], default: ["learner"] },
    ageBracket: { type: String, enum: ["under_16", "16_plus"], required: true },
    guardian: {
      email: { type: String, trim: true, lowercase: true, maxlength: 254 },
      consentAt: { type: Date },
      method: { type: String, maxlength: 40 },
    },
    consents: { type: [consentSchema], default: [] },
    failedLogins: { type: Number, default: 0 },
    lockedUntil: { type: Date },
    deletedAt: { type: Date },
    suspendedAt: { type: Date },
    suspendedReason: { type: String, maxlength: 200 },
    totp: {
      secretEnc: { type: String, maxlength: 400 },
      enabledAt: { type: Date },
      recoveryHashes: { type: [String], default: undefined },
      lastStep: { type: Number },
    },
  },
  { timestamps: true, versionKey: false },
);

userSchema.index({ email: 1 }, { unique: true });
// Unique only where a username exists, so accounts from before usernames were introduced do not collide.
userSchema.index(
  { username: 1 },
  { unique: true, partialFilterExpression: { username: { $type: "string" } } },
);
userSchema.index({ "pendingEmail.tokenHash": 1 }, { sparse: true });
userSchema.index({ deletedAt: 1 }, { sparse: true });
userSchema.index({ roles: 1 });
userSchema.index({ createdAt: -1 });

export const UserModel = model("User", userSchema);
