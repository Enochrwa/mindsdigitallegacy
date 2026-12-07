import type { Page, PageRequest } from "../../core/page.js";
import type { AssignmentSubmission, QuizAttempt, SubmissionStatus } from "./assessments.types.js";

export type NewAttempt = Omit<QuizAttempt, "id">;

export interface QuizAttemptRepository {
  /** Oldest first. */
  listForLesson(userId: string, lessonId: string): Promise<QuizAttempt[]>;
  listForCourse(userId: string, courseId: string): Promise<QuizAttempt[]>;
  listForUser(userId: string): Promise<QuizAttempt[]>;
  /**
   * Stores one attempt. If this learner already used this idempotency key for this lesson, returns that attempt with
   * `replayed: true` and writes nothing. If another request took the same attempt number first, throws
   * AttemptConflictError so the caller can count again. Both guarantees rest on unique indexes, not on a prior read.
   */
  create(input: NewAttempt): Promise<{ attempt: QuizAttempt; replayed: boolean }>;
  /** Used by the account purge. */
  removeAllForUser(userId: string): Promise<number>;
}

export interface ReviewQueueQuery extends PageRequest {
  /** Only these courses. Undefined means every course (staff with full course rights). */
  courseIds?: string[] | undefined;
  status?: SubmissionStatus | undefined;
}

export interface SubmissionRepository {
  find(userId: string, lessonId: string): Promise<AssignmentSubmission | null>;
  findById(id: string): Promise<AssignmentSubmission | null>;
  listForCourse(userId: string, courseId: string): Promise<AssignmentSubmission[]>;
  listForUser(userId: string): Promise<AssignmentSubmission[]>;
  /**
   * Creates the learner's submission or replaces its content. A resubmission goes back to `submitted`, clears the
   * previous review and counts a new revision. Refuses (returns null) when the work was already accepted.
   */
  save(input: {
    userId: string;
    courseId: string;
    lessonId: string;
    text?: string | undefined;
    link?: string | undefined;
    now: Date;
  }): Promise<AssignmentSubmission | null>;
  /** Records a decision. Returns null if the submission does not exist. */
  review(
    id: string,
    input: {
      status: "accepted" | "needs_revision";
      feedback?: string | undefined;
      by: string;
      at: Date;
    },
  ): Promise<AssignmentSubmission | null>;
  /** Staff queue, oldest waiting first. */
  listQueue(query: ReviewQueueQuery): Promise<Page<AssignmentSubmission>>;
  removeAllForUser(userId: string): Promise<number>;
}

/** What the courses service needs in order to decide completion: which assessed lessons are really done. */
export interface AssessmentEvidence {
  /** Lesson ids with a passed quiz attempt or an accepted assignment, for this learner and course. */
  doneLessonIds(userId: string, courseId: string): Promise<Set<string>>;
}

export function evidenceFrom(
  attempts: Pick<QuizAttemptRepository, "listForCourse">,
  submissions: Pick<SubmissionRepository, "listForCourse">,
): AssessmentEvidence {
  return {
    async doneLessonIds(userId, courseId) {
      const [a, s] = await Promise.all([
        attempts.listForCourse(userId, courseId),
        submissions.listForCourse(userId, courseId),
      ]);
      return new Set([
        ...a.filter((x) => x.passed).map((x) => x.lessonId),
        ...s.filter((x) => x.status === "accepted").map((x) => x.lessonId),
      ]);
    },
  };
}
