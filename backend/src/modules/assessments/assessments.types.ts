/**
 * Quiz attempts and assignment submissions (Sprint 8, L2). Rules for grading live in assessments.rules.ts and the
 * decision record is docs/adr/0012-server-side-grading.md.
 */

/** One graded try at a quiz. Immutable once written: a learner never edits an attempt, they make a new one. */
export interface QuizAttempt {
  id: string;
  userId: string;
  courseId: string;
  lessonId: string;
  /** 1-based, unique per learner and lesson. The attempts cap is enforced against this number. */
  attemptNumber: number;
  /** Client-generated; a replayed submit with the same key returns the stored attempt instead of counting twice. */
  idempotencyKey: string;
  /** question id -> chosen option ids. Kept so a staff member can see what the learner answered. */
  answers: Record<string, string[]>;
  scorePercent: number;
  passed: boolean;
  /** Questions answered wrongly. Stored at grading time so later edits to the quiz do not rewrite history. */
  incorrectQuestionIds: string[];
  submittedAt: Date;
}

export const SUBMISSION_STATUSES = ["submitted", "accepted", "needs_revision"] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];

/** A learner's current work for one assignment lesson. One row per learner and lesson; `revision` counts resubmissions. */
export interface AssignmentSubmission {
  id: string;
  userId: string;
  courseId: string;
  lessonId: string;
  text?: string | undefined;
  /** https only. */
  link?: string | undefined;
  status: SubmissionStatus;
  /** What the reviewer wrote to the learner. Shown to the learner, so it must never hold private staff notes. */
  feedback?: string | undefined;
  reviewedBy?: string | undefined;
  reviewedAt?: Date | undefined;
  revision: number;
  submittedAt: Date;
  updatedAt: Date;
}

export class AttemptConflictError extends Error {
  constructor() {
    super("ATTEMPT_CONFLICT");
  }
}

export const MAX_SUBMISSION_TEXT = 5000;
export const MAX_FEEDBACK = 1000;
