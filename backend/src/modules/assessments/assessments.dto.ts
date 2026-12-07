import { mayRevealAnswers } from "./assessments.rules.js";
import type { AssignmentSubmission, QuizAttempt } from "./assessments.types.js";
import type { AssignmentSpec, QuizSpec } from "../courses/courses.types.js";

/**
 * What a learner may see of a quiz. Built field by field on purpose: `correctOptionIds` and `explanation` are not
 * copied here, so adding a field to the stored quiz can never leak it. The only place answers leave the server for a
 * learner is `review` in `toQuizState`, and only after a pass or the last attempt.
 */
export interface LearnerQuizDto {
  passMarkPercent: number;
  maxAttempts: number;
  questions: {
    id: string;
    prompt: string;
    /** True when more than one option is correct ("select all that apply"). Says nothing about which. */
    multiple: boolean;
    options: { id: string; text: string }[];
  }[];
}

export function toLearnerQuiz(quiz: QuizSpec): LearnerQuizDto {
  return {
    passMarkPercent: quiz.passMarkPercent,
    maxAttempts: quiz.maxAttempts,
    questions: quiz.questions.map((q) => ({
      id: q.id,
      prompt: q.prompt,
      multiple: q.correctOptionIds.length > 1,
      options: q.options.map((o) => ({ id: o.id, text: o.text })),
    })),
  };
}

export interface AttemptResultDto {
  attemptNumber: number;
  scorePercent: number;
  passed: boolean;
  submittedAt: string;
  /** Which questions to revisit. Not what the right answer is. */
  incorrectQuestionIds: string[];
}

export interface QuizStateDto {
  attemptsUsed: number;
  attemptsLeft: number;
  passed: boolean;
  bestScorePercent?: number;
  last?: AttemptResultDto;
  /** Present only when the learner has passed or used every attempt. */
  review?: { questionId: string; correctOptionIds: string[]; explanation?: string }[];
}

export const toAttemptResult = (a: QuizAttempt): AttemptResultDto => ({
  attemptNumber: a.attemptNumber,
  scorePercent: a.scorePercent,
  passed: a.passed,
  submittedAt: a.submittedAt.toISOString(),
  incorrectQuestionIds: a.incorrectQuestionIds,
});

export function toQuizState(quiz: QuizSpec, attempts: QuizAttempt[]): QuizStateDto {
  const passed = attempts.some((a) => a.passed);
  const last = attempts.at(-1);
  const best = attempts.reduce<number | undefined>(
    (m, a) => (m === undefined || a.scorePercent > m ? a.scorePercent : m),
    undefined,
  );
  return {
    attemptsUsed: attempts.length,
    attemptsLeft: Math.max(0, quiz.maxAttempts - attempts.length),
    passed,
    ...(best === undefined ? {} : { bestScorePercent: best }),
    ...(last === undefined ? {} : { last: toAttemptResult(last) }),
    ...(mayRevealAnswers(passed, attempts.length, quiz.maxAttempts)
      ? {
          review: quiz.questions.map((q) => ({
            questionId: q.id,
            correctOptionIds: q.correctOptionIds,
            ...(q.explanation === undefined ? {} : { explanation: q.explanation }),
          })),
        }
      : {}),
  };
}

export interface LearnerAssignmentDto {
  instructions: string;
  submission: AssignmentSpec["submission"];
}

export const toLearnerAssignment = (a: AssignmentSpec): LearnerAssignmentDto => ({
  instructions: a.instructions,
  submission: a.submission,
});

/** The learner's own view of a submission. The reviewer's id stays server-side. */
export interface SubmissionDto {
  status: AssignmentSubmission["status"];
  text?: string;
  link?: string;
  feedback?: string;
  revision: number;
  submittedAt: string;
  reviewedAt?: string;
}

export const toSubmissionDto = (s: AssignmentSubmission): SubmissionDto => ({
  status: s.status,
  ...(s.text === undefined ? {} : { text: s.text }),
  ...(s.link === undefined ? {} : { link: s.link }),
  ...(s.feedback === undefined ? {} : { feedback: s.feedback }),
  revision: s.revision,
  submittedAt: s.submittedAt.toISOString(),
  ...(s.reviewedAt === undefined ? {} : { reviewedAt: s.reviewedAt.toISOString() }),
});
