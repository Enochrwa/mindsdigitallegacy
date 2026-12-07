import { AppError, notFound } from "../../core/errors.js";
import { ipPrefix } from "../../core/security/tokens.js";
import type { AuditLog } from "../audit/audit.js";
import type { RequestContext } from "../auth/auth.service.js";
import type { CatalogueAdminRepository } from "../courses/courses.admin.js";
import type { CatalogueRepository } from "../courses/courses.repository.js";
import type { CoursesService } from "../courses/courses.service.js";
import type { UserRepository } from "../users/users.repository.js";
import { toAttemptResult, toQuizState, toSubmissionDto } from "./assessments.dto.js";
import type { AttemptResultDto, QuizStateDto, SubmissionDto } from "./assessments.dto.js";
import type { QuizAttemptRepository, SubmissionRepository } from "./assessments.repository.js";
import { answerProblems, gradeQuiz } from "./assessments.rules.js";
import { AttemptConflictError } from "./assessments.types.js";
import type { AssignmentSubmission } from "./assessments.types.js";

export interface AssessmentsDeps {
  courses: CoursesService;
  catalogue: CatalogueRepository;
  catalogueAdmin: CatalogueAdminRepository;
  attempts: QuizAttemptRepository;
  submissions: SubmissionRepository;
  users: Pick<UserRepository, "findById">;
  audit: AuditLog;
  now?: () => Date;
}

/** What staff see in the review queue. The learner's display name only: no email, no id of the account. */
export interface ReviewItemDto {
  id: string;
  status: AssignmentSubmission["status"];
  learnerName: string;
  course: { id: string; slug: string; title: string };
  lesson: { id: string; title: string; instructions: string };
  text?: string;
  link?: string;
  feedback?: string;
  revision: number;
  submittedAt: string;
  reviewedAt?: string;
}

export interface QuizSubmitResult {
  result: AttemptResultDto;
  quizState: QuizStateDto;
  /** True when this request repeated an earlier submit: nothing was counted twice. */
  replayed: boolean;
}

const MAX_CONFLICT_RETRIES = 3;

export function createAssessmentsService(deps: AssessmentsDeps) {
  const { courses, catalogue, catalogueAdmin, attempts, submissions, audit } = deps;
  const now = deps.now ?? ((): Date => new Date());

  const unlockedOrThrow = (
    enrolment: Awaited<ReturnType<CoursesService["authorise"]>>["enrolment"],
  ) => {
    if (
      enrolment === null ||
      enrolment.status === "withdrawn" ||
      enrolment.access.state !== "unlocked"
    )
      throw new AppError(403, "ENROLMENT_REQUIRED", "Enrol in this course to open its lessons.");
  };

  return {
    async submitQuiz(
      userId: string,
      courseSlug: string,
      lessonSlug: string,
      input: { idempotencyKey: string; answers: Record<string, string[]> },
      ctx: RequestContext,
    ): Promise<QuizSubmitResult> {
      const { course, lesson, enrolment } = await courses.authorise(userId, courseSlug, lessonSlug);
      const quiz = lesson.quiz;
      if (lesson.kind !== "quiz" || quiz === undefined) throw notFound();
      unlockedOrThrow(enrolment);

      const problems = answerProblems(quiz, input.answers);
      if (problems.length > 0)
        throw new AppError(
          422,
          "VALIDATION_ERROR",
          "Check your answers.",
          problems.map((p) => ({ path: p.questionId ?? "answers", message: p.message })),
        );

      for (let tries = 0; tries < MAX_CONFLICT_RETRIES; tries += 1) {
        const history = await attempts.listForLesson(userId, lesson.id);
        // A replay is answered from the stored attempt, even when the cap has been reached since.
        const replay = history.find((a) => a.idempotencyKey === input.idempotencyKey);
        if (replay !== undefined) {
          if (replay.passed)
            await courses.recordAssessedCompletion(userId, course.id, lesson.id, ctx);
          return {
            result: toAttemptResult(replay),
            quizState: toQuizState(quiz, history),
            replayed: true,
          };
        }
        if (history.some((a) => a.passed))
          throw new AppError(409, "QUIZ_ALREADY_PASSED", "You have already passed this quiz.");
        if (history.length >= quiz.maxAttempts)
          throw new AppError(
            409,
            "ATTEMPTS_EXHAUSTED",
            "You have used every attempt for this quiz.",
          );

        const grade = gradeQuiz(quiz, input.answers);
        try {
          const saved = await attempts.create({
            userId,
            courseId: course.id,
            lessonId: lesson.id,
            attemptNumber: history.length + 1,
            idempotencyKey: input.idempotencyKey,
            answers: input.answers,
            scorePercent: grade.scorePercent,
            passed: grade.passed,
            incorrectQuestionIds: grade.incorrectQuestionIds,
            submittedAt: now(),
          });
          if (saved.attempt.passed)
            await courses.recordAssessedCompletion(userId, course.id, lesson.id, ctx);
          const after = await attempts.listForLesson(userId, lesson.id);
          return {
            result: toAttemptResult(saved.attempt),
            quizState: toQuizState(quiz, after),
            replayed: saved.replayed,
          };
        } catch (e) {
          if (e instanceof AttemptConflictError) continue; // another request took this number: count again
          throw e;
        }
      }
      throw new AppError(409, "CONFLICT", "Please try again.");
    },

    async submitAssignment(
      userId: string,
      courseSlug: string,
      lessonSlug: string,
      input: { text?: string | undefined; link?: string | undefined },
    ): Promise<SubmissionDto> {
      const { course, lesson, enrolment } = await courses.authorise(userId, courseSlug, lessonSlug);
      const spec = lesson.assignment;
      if (lesson.kind !== "assignment" || spec === undefined) throw notFound();
      unlockedOrThrow(enrolment);
      if (spec.submission === "text" && input.link !== undefined)
        throw new AppError(422, "VALIDATION_ERROR", "This assignment takes written answers only.", [
          { path: "link", message: "Write your answer instead of adding a link." },
        ]);
      if (spec.submission === "link" && input.text !== undefined)
        throw new AppError(422, "VALIDATION_ERROR", "This assignment takes a link only.", [
          { path: "text", message: "Add a link instead of writing an answer." },
        ]);
      const saved = await submissions.save({
        userId,
        courseId: course.id,
        lessonId: lesson.id,
        text: input.text,
        link: input.link,
        now: now(),
      });
      if (saved === null)
        throw new AppError(409, "ALREADY_ACCEPTED", "Your work was already accepted.");
      return toSubmissionDto(saved);
    },

    /** Staff queue. `courseIds` limits it to the reviewer's own courses; undefined means every course. */
    async reviewQueue(query: {
      courseIds?: string[] | undefined;
      status?: AssignmentSubmission["status"] | undefined;
      page: number;
      pageSize: number;
    }) {
      const page = await submissions.listQueue(query);
      const items: ReviewItemDto[] = [];
      for (const s of page.items) {
        const [learner, lesson, course] = await Promise.all([
          deps.users.findById(s.userId),
          catalogueAdmin.findLessonById(s.lessonId),
          catalogue.findCoursesByIds([s.courseId]).then((c) => c[0]),
        ]);
        if (lesson === null || course === undefined) continue;
        items.push({
          id: s.id,
          status: s.status,
          learnerName: learner?.displayName ?? "(removed account)",
          course: { id: course.id, slug: course.slug, title: course.title },
          lesson: {
            id: lesson.id,
            title: lesson.title,
            instructions: lesson.assignment?.instructions ?? "",
          },
          ...(s.text === undefined ? {} : { text: s.text }),
          ...(s.link === undefined ? {} : { link: s.link }),
          ...(s.feedback === undefined ? {} : { feedback: s.feedback }),
          revision: s.revision,
          submittedAt: s.submittedAt.toISOString(),
          ...(s.reviewedAt === undefined ? {} : { reviewedAt: s.reviewedAt.toISOString() }),
        });
      }
      return { ...page, items };
    },

    /**
     * Records a decision. A reviewer outside `scope` gets "not found", as for any course that is not theirs.
     * Accepting finishes the lesson for the learner; asking for a revision takes the credit back if it was given.
     */
    async review(input: {
      reviewerId: string;
      scope: string[] | undefined;
      submissionId: string;
      decision: "accepted" | "needs_revision";
      feedback?: string | undefined;
      ctx: RequestContext;
    }): Promise<AssignmentSubmission> {
      const found = await submissions.findById(input.submissionId);
      if (found === null || (input.scope !== undefined && !input.scope.includes(found.courseId)))
        throw notFound();
      if (input.decision === "needs_revision" && (input.feedback ?? "").trim() === "")
        throw new AppError(422, "VALIDATION_ERROR", "Tell the learner what to change.", [
          { path: "feedback", message: "Add a short note so the learner knows what to improve." },
        ]);
      const at = now();
      const saved = await submissions.review(found.id, {
        status: input.decision,
        feedback: input.feedback,
        by: input.reviewerId,
        at,
      });
      if (saved === null) throw notFound();
      if (input.decision === "accepted")
        await courses.recordAssessedCompletion(
          found.userId,
          found.courseId,
          found.lessonId,
          input.ctx,
        );
      else await courses.refreshCompletion(found.userId, found.courseId, input.ctx);
      await audit.append({
        at,
        actorId: input.reviewerId,
        action: "admin.assignment.review",
        requestId: input.ctx.requestId,
        ipPrefix: ipPrefix(input.ctx.ip),
        outcome: "success",
        meta: { targetType: "assignment", targetId: found.id, detail: input.decision },
      });
      return saved;
    },
  };
}

export type AssessmentsService = ReturnType<typeof createAssessmentsService>;
