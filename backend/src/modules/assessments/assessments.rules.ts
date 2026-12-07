import type { AssignmentSpec, QuizQuestion, QuizSpec } from "../courses/courses.types.js";
import { QUIZ_ID_PATTERN, QUIZ_LIMITS } from "../courses/courses.types.js";

/** Pure rules for quizzes: authoring checks, answer checks and grading. No database, no HTTP. */

/** Every problem with a quiz as authored, in plain words, so an editor can fix them in one pass. */
export function quizProblems(quiz: QuizSpec): string[] {
  const out: string[] = [];
  if (
    !Number.isInteger(quiz.passMarkPercent) ||
    quiz.passMarkPercent < 1 ||
    quiz.passMarkPercent > 100
  )
    out.push("The pass mark must be a whole number from 1 to 100.");
  if (
    !Number.isInteger(quiz.maxAttempts) ||
    quiz.maxAttempts < 1 ||
    quiz.maxAttempts > QUIZ_LIMITS.attempts
  )
    out.push(`Attempts must be a whole number from 1 to ${String(QUIZ_LIMITS.attempts)}.`);
  if (quiz.questions.length === 0) out.push("A quiz needs at least one question.");
  if (quiz.questions.length > QUIZ_LIMITS.questions)
    out.push(`A quiz can have at most ${String(QUIZ_LIMITS.questions)} questions.`);

  const seen = new Set<string>();
  quiz.questions.forEach((q, i) => {
    const at = `Question ${String(i + 1)}`;
    if (!QUIZ_ID_PATTERN.test(q.id)) out.push(`${at}: the id may use a-z, 0-9, - and _ only.`);
    if (seen.has(q.id)) out.push(`${at}: the id "${q.id}" is used twice.`);
    seen.add(q.id);
    if (q.options.length < 2) out.push(`${at}: give at least two options.`);
    if (q.options.length > QUIZ_LIMITS.options)
      out.push(`${at}: at most ${String(QUIZ_LIMITS.options)} options.`);
    const ids = q.options.map((o) => o.id);
    if (ids.some((id) => !QUIZ_ID_PATTERN.test(id)))
      out.push(`${at}: option ids may use a-z, 0-9, - and _ only.`);
    if (new Set(ids).size !== ids.length) out.push(`${at}: two options share an id.`);
    const texts = q.options.map((o) => o.text.trim().toLowerCase());
    if (new Set(texts).size !== texts.length) out.push(`${at}: two options say the same thing.`);
    if (q.correctOptionIds.length === 0) out.push(`${at}: mark at least one correct option.`);
    if (new Set(q.correctOptionIds).size !== q.correctOptionIds.length)
      out.push(`${at}: a correct option is listed twice.`);
    if (q.correctOptionIds.some((c) => !ids.includes(c)))
      out.push(`${at}: a correct answer does not match any option.`);
    if (q.correctOptionIds.length === q.options.length && q.options.length > 1)
      out.push(`${at}: every option is marked correct, so the question tests nothing.`);
  });
  return out;
}

export function assignmentProblems(a: AssignmentSpec): string[] {
  return a.instructions.trim().length < 20
    ? ["Assignment instructions need at least a sentence of detail."]
    : [];
}

export type AnswerProblem = { questionId?: string; message: string };

/** Checks the shape of a learner's answers against the quiz. It never says which option is right. */
export function answerProblems(quiz: QuizSpec, answers: Record<string, string[]>): AnswerProblem[] {
  const out: AnswerProblem[] = [];
  const byId = new Map(quiz.questions.map((q) => [q.id, q]));
  for (const id of Object.keys(answers)) {
    if (!byId.has(id)) out.push({ questionId: id, message: "That question is not in this quiz." });
  }
  for (const q of quiz.questions) {
    const chosen = answers[q.id];
    if (chosen === undefined || chosen.length === 0) {
      out.push({ questionId: q.id, message: "Answer every question before you submit." });
      continue;
    }
    if (new Set(chosen).size !== chosen.length)
      out.push({ questionId: q.id, message: "An option was chosen twice." });
    if (chosen.some((c) => !q.options.some((o) => o.id === c)))
      out.push({ questionId: q.id, message: "That option is not part of this question." });
    if (q.correctOptionIds.length === 1 && chosen.length > 1)
      out.push({ questionId: q.id, message: "Choose one option for this question." });
  }
  return out;
}

const sameSet = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((x) => b.includes(x));

export const isCorrect = (q: QuizQuestion, chosen: readonly string[]): boolean =>
  sameSet(q.correctOptionIds, chosen);

export interface Grade {
  correct: number;
  total: number;
  scorePercent: number;
  passed: boolean;
  incorrectQuestionIds: string[];
}

/**
 * A question counts only when the chosen set equals the correct set exactly (no partial credit, so choosing every
 * option never helps). The pass test uses integer arithmetic so a mark of 70 passes at exactly 7 of 10.
 */
export function gradeQuiz(quiz: QuizSpec, answers: Record<string, string[]>): Grade {
  const incorrect = quiz.questions
    .filter((q) => !isCorrect(q, answers[q.id] ?? []))
    .map((q) => q.id);
  const total = quiz.questions.length;
  const correct = total - incorrect.length;
  return {
    correct,
    total,
    scorePercent: total === 0 ? 0 : Math.round((correct / total) * 100),
    passed: total > 0 && correct * 100 >= quiz.passMarkPercent * total,
    incorrectQuestionIds: incorrect,
  };
}

/** After a pass, or once every attempt is used, the learner may see the answers and explanations. Never before. */
export const mayRevealAnswers = (passed: boolean, used: number, max: number): boolean =>
  passed || used >= max;
