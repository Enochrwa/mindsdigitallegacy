import type { LearnerQuiz } from "./academy";

type Answers = Record<string, string[]>;

/** Which questions still need an answer. Kept pure so the rule is tested without a browser. */
export function unanswered(quiz: LearnerQuiz, answers: Answers): string[] {
  return quiz.questions.filter((q) => (answers[q.id]?.length ?? 0) === 0).map((q) => q.id);
}

/** The next value of one question's answer when an option is toggled. Single-choice questions hold one option. */
export function toggleAnswer(multiple: boolean, current: string[], optionId: string): string[] {
  if (!multiple) return [optionId];
  return current.includes(optionId)
    ? current.filter((o) => o !== optionId)
    : [...current, optionId];
}

/** Whether an assignment form offers a text box, a link box or both. */
export const modeShows = (mode: "text" | "link" | "either") => ({
  text: mode !== "link",
  link: mode !== "text",
});

/** "2026-12-07" shown as "7 December 2026", whatever the visitor's time zone. */
export function formatIssued(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return day;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
