import { Schema, model } from "mongoose";
import { FEEDBACK_CATEGORIES, FEEDBACK_STATUSES } from "./feedback.types.js";

const feedbackSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, required: true },
    category: { type: String, enum: FEEDBACK_CATEGORIES, required: true },
    rating: { type: Number, min: 1, max: 5 },
    message: { type: String, required: true, minlength: 5, maxlength: 2000 },
    path: { type: String, required: true, maxlength: 160 },
    status: { type: String, enum: FEEDBACK_STATUSES, default: "new" },
    handledBy: { type: Schema.Types.ObjectId },
    handledAt: { type: Date },
    staffNote: { type: String, maxlength: 1000 },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false, strict: "throw" },
);
feedbackSchema.index({ status: 1, createdAt: -1 });
feedbackSchema.index({ userId: 1, createdAt: -1 });
export const FeedbackModel = model("Feedback", feedbackSchema);
