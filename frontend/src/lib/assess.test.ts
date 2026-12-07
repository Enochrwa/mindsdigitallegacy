import { describe, expect, it } from "vitest";
import type { LearnerQuiz } from "./academy";
import { suggestStart } from "./academy";
import { cleanQuiz, emptyQuiz, newQuestion, quizDraftProblems } from "./admin";
import { formatIssued, modeShows, toggleAnswer, unanswered } from "./assess";

const quiz: LearnerQuiz = {
  passMarkPercent: 70,
  maxAttempts: 3,
  questions: [
    {
      id: "q1",
      prompt: "One",
      multiple: false,
      options: [
        { id: "a", text: "A" },
        { id: "b", text: "B" },
      ],
    },
    {
      id: "q2",
      prompt: "Two",
      multiple: true,
      options: [
        { id: "a", text: "A" },
        { id: "b", text: "B" },
      ],
    },
  ],
};

describe("quiz answering helpers", () => {
  it("lists the questions still to answer", () => {
    expect(unanswered(quiz, {})).toEqual(["q1", "q2"]);
    expect(unanswered(quiz, { q1: ["a"], q2: [] })).toEqual(["q2"]);
    expect(unanswered(quiz, { q1: ["a"], q2: ["b"] })).toEqual([]);
  });
  it("replaces a single choice and toggles a multiple choice", () => {
    expect(toggleAnswer(false, ["a"], "b")).toEqual(["b"]);
    expect(toggleAnswer(true, ["a"], "b")).toEqual(["a", "b"]);
    expect(toggleAnswer(true, ["a", "b"], "a")).toEqual(["b"]);
  });
  it("shows the boxes the assignment mode allows", () => {
    expect(modeShows("text")).toEqual({ text: true, link: false });
    expect(modeShows("link")).toEqual({ text: false, link: true });
    expect(modeShows("either")).toEqual({ text: true, link: true });
  });
});

describe("certificate date", () => {
  it("formats the issue day the same in every time zone", () => {
    expect(formatIssued("2026-12-07")).toBe("7 December 2026");
    expect(formatIssued("garbage")).toBe("garbage");
  });
});

describe("quiz authoring helpers", () => {
  it("makes unique question and option ids", () => {
    const first = newQuestion([]);
    const second = newQuestion([first]);
    expect(second.id).not.toBe(first.id);
    expect(new Set(first.options.map((o) => o.id)).size).toBe(2);
  });
  it("explains what is missing before saving", () => {
    const q = emptyQuiz();
    expect(quizDraftProblems(q).join(" ")).toMatch(/write the question/);
    expect(quizDraftProblems(q).join(" ")).toMatch(/mark the correct option/);
    const ok = {
      ...q,
      questions: [
        {
          ...q.questions[0]!,
          prompt: " Which? ",
          options: [
            { id: "o1", text: " A " },
            { id: "o2", text: "B" },
          ],
          correctOptionIds: ["o1"],
          explanation: "  ",
        },
      ],
    };
    expect(quizDraftProblems(ok)).toEqual([]);
    const cleaned = cleanQuiz(ok);
    expect(cleaned.questions[0]).toEqual({
      id: "q1",
      prompt: "Which?",
      options: [
        { id: "o1", text: "A" },
        { id: "o2", text: "B" },
      ],
      correctOptionIds: ["o1"],
    });
  });
  it("refuses a question where every option is correct", () => {
    const q = emptyQuiz();
    const all = {
      ...q,
      questions: [
        {
          ...q.questions[0]!,
          prompt: "x",
          options: [
            { id: "o1", text: "A" },
            { id: "o2", text: "B" },
          ],
          correctOptionIds: ["o1", "o2"],
        },
      ],
    };
    expect(quizDraftProblems(all).join(" ")).toMatch(/not every option/);
  });
});

describe("suggestStart", () => {
  const courses = [
    { slug: "b1", level: "beginner" as const },
    { slug: "b2", level: "beginner" as const },
    { slug: "i1", level: "intermediate" as const },
  ];
  it("suggests nothing without a level", () => {
    expect(suggestStart(courses, null, new Set())).toBeUndefined();
  });
  it("prefers the learner's level and skips courses already started", () => {
    expect(suggestStart(courses, "beginner", new Set())?.slug).toBe("b1");
    expect(suggestStart(courses, "beginner", new Set(["b1"]))?.slug).toBe("b2");
  });
  it("falls back to the nearest lower level, then higher", () => {
    expect(suggestStart(courses, "advanced", new Set())?.slug).toBe("i1");
    expect(suggestStart(courses, "intermediate", new Set(["i1"]))?.slug).toBe("b1");
    expect(suggestStart(courses, "beginner", new Set(["b1", "b2"]))?.slug).toBe("i1");
  });
});
