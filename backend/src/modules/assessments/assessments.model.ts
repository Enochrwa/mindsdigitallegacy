import { Schema, model } from "mongoose";
import { SUBMISSION_STATUSES } from "./assessments.types.js";

/** Collections: quizattempts, assignmentsubmissions. Field meanings: docs/07-data-model.md. */
const options = { timestamps: false, versionKey: false, strict: "throw" } as const;

export const quizAttemptSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    courseId: { type: Schema.Types.ObjectId, ref: "Course", required: true },
    lessonId: { type: Schema.Types.ObjectId, ref: "Lesson", required: true },
    attemptNumber: { type: Number, required: true, min: 1, max: 100 },
    idempotencyKey: { type: String, required: true, match: /^[A-Za-z0-9_-]{8,64}$/ },
    /** question id -> option ids. Stored as an array of pairs so question ids never become field names. */
    answers: {
      type: [
        new Schema(
          {
            questionId: { type: String, required: true, maxlength: 24 },
            optionIds: { type: [{ type: String, maxlength: 24 }], default: [] },
          },
          { _id: false, strict: "throw" },
        ),
      ],
      default: [],
    },
    scorePercent: { type: Number, required: true, min: 0, max: 100 },
    passed: { type: Boolean, required: true },
    incorrectQuestionIds: { type: [{ type: String, maxlength: 24 }], default: [] },
    submittedAt: { type: Date, required: true },
  },
  options,
);
// The two unique indexes are the cap and the replay guard: they hold even when two requests race.
quizAttemptSchema.index({ userId: 1, lessonId: 1, attemptNumber: 1 }, { unique: true });
quizAttemptSchema.index({ userId: 1, lessonId: 1, idempotencyKey: 1 }, { unique: true });
quizAttemptSchema.index({ userId: 1, courseId: 1 });

export const submissionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    courseId: { type: Schema.Types.ObjectId, ref: "Course", required: true },
    lessonId: { type: Schema.Types.ObjectId, ref: "Lesson", required: true },
    text: { type: String, maxlength: 5000 },
    link: { type: String, match: /^https:\/\//, maxlength: 500 },
    status: { type: String, enum: SUBMISSION_STATUSES, required: true },
    feedback: { type: String, maxlength: 1000 },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
    reviewedAt: { type: Date },
    revision: { type: Number, required: true, min: 1 },
    submittedAt: { type: Date, required: true },
    updatedAt: { type: Date, required: true },
  },
  options,
);
submissionSchema.index({ userId: 1, lessonId: 1 }, { unique: true });
submissionSchema.index({ courseId: 1, status: 1, submittedAt: 1 });
submissionSchema.index({ userId: 1, courseId: 1 });

export const QuizAttemptModel = model("QuizAttempt", quizAttemptSchema);
export const SubmissionModel = model("AssignmentSubmission", submissionSchema);
