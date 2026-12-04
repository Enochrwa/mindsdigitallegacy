import { describe, expect, it } from "vitest";
import {
  answerList,
  nextQuestionId,
  parseFilters,
  parseSkills,
  searchQueryString,
  toDraft,
  toQuestions,
  unanswered,
} from "./internships";
import type { ScreeningQuestion } from "./internships";

const questions: ScreeningQuestion[] = [
  { id: "q1", label: "Do you have a laptop?", kind: "yes_no", required: true },
  { id: "q2", label: "Anything else to add?", kind: "text", required: false },
];

describe("search filters in the address", () => {
  it("keeps known values and ignores everything else", () => {
    expect(
      parseFilters({
        q: "excel",
        department: "data_bi",
        mode: "teleport",
        compensation: 7,
        under18: true,
        closingSoon: "yes",
        sort: "newest",
        extra: "<script>",
      }),
    ).toEqual({ q: "excel", department: "data_bi", under18: true });
  });

  it("builds only the parameters the API accepts", () => {
    expect(searchQueryString({}, 1)).toBe("");
    expect(searchQueryString({ q: "  web design ", under18: true, sort: "closing" }, 2)).toBe(
      "?q=web+design&openToUnder18=true&sort=closing&page=2",
    );
  });
});

describe("skills and screening questions", () => {
  it("splits skills, drops repeats and respects the limit", () => {
    expect(parseSkills("Excel, excel; Python\nSQL, x", 2)).toEqual(["Excel", "Python"]);
  });

  it("finds the first unanswered required question and sends only filled answers", () => {
    expect(unanswered(questions, {})?.id).toBe("q1");
    expect(unanswered(questions, { q1: "yes" })).toBeNull();
    expect(answerList(questions, { q1: "yes", q2: "  ", gone: "x" })).toEqual([
      { questionId: "q1", answer: "yes" },
    ]);
  });

  it("round-trips a question through the editor and never sends options for other kinds", () => {
    const draft = toDraft({
      id: "q1",
      label: "Pick a day",
      kind: "choice",
      required: true,
      options: ["Monday", "Friday"],
    });
    expect(toQuestions([draft])[0]?.options).toEqual(["Monday", "Friday"]);
    expect(toQuestions([{ ...draft, kind: "text" }])[0]).not.toHaveProperty("options");
    expect(toQuestions([{ ...draft, label: "  " }])).toEqual([]);
  });

  it("never reuses an id that is still in use", () => {
    const draft = toDraft(questions[0]!);
    expect(nextQuestionId([draft])).toBe("q2");
    expect(nextQuestionId([{ ...draft, id: "q2" }])).toBe("q1");
  });
});
