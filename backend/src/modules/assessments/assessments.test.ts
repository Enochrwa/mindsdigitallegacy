/* eslint-disable @typescript-eslint/no-unsafe-member-access -- supertest types response bodies as any */
import { describe, expect, it } from "vitest";
import { CSRF, harness } from "../../testing/harness.js";
import { assignmentProblems, gradeQuiz, quizProblems } from "./assessments.rules.js";
import type { QuizSpec } from "../courses/courses.types.js";

const COURSE = "introduction-to-computers";
const QUIZ = "computers-quiz";
const READINGS = [
  "what-is-a-computer",
  "hardware-and-software",
  "starting-and-shutting-down",
  "files-and-folders",
];
const RIGHT = {
  "input-output": ["a"],
  hardware: ["a", "c"],
  saving: ["a"],
  shutdown: ["b"],
};
const WRONG = { "input-output": ["b"], hardware: ["b"], saving: ["b"], shutdown: ["a"] };
const ONE_WRONG = { ...RIGHT, shutdown: ["a"] };

function setup() {
  const t = harness({
    env: { RATE_LIMIT_LEARNING_PER_MINUTE: "1000" },
  });
  const as = (cookie: string) => ({
    get: (path: string) => t.api.get(`/api/v1${path}`).set("Cookie", cookie),
    post: (path: string, body?: object) =>
      t.api
        .post(`/api/v1${path}`)
        .set(CSRF)
        .set("Cookie", cookie)
        .send(body ?? {}),
    put: (path: string, body?: object) =>
      t.api
        .put(`/api/v1${path}`)
        .set(CSRF)
        .set("Cookie", cookie)
        .send(body ?? {}),
  });
  let n = 0;
  const key = (): string => `key-${String((n += 1))}-abcdefgh`;
  return { t, as, key };
}

async function enrolled(s: ReturnType<typeof setup>, email: string) {
  const l = await s.t.learner(email);
  const api = s.as(l.cookie);
  expect((await api.post(`/courses/${COURSE}/enrol`)).status).toBe(201);
  return { ...l, api };
}

const attempt = (
  api: ReturnType<ReturnType<typeof setup>["as"]>,
  answers: Record<string, string[]>,
  idempotencyKey: string,
) => api.post(`/courses/${COURSE}/lessons/${QUIZ}/quiz-attempts`, { idempotencyKey, answers });

describe("quiz rules", () => {
  const spec: QuizSpec = {
    passMarkPercent: 70,
    maxAttempts: 2,
    questions: Array.from({ length: 10 }, (_, i) => ({
      id: `q${String(i)}`,
      prompt: "Pick",
      options: [
        { id: "a", text: "A" },
        { id: "b", text: "B" },
        { id: "c", text: "C" },
      ],
      correctOptionIds: i === 0 ? ["a", "b"] : ["a"],
    })),
  };

  it("passes at exactly the pass mark and needs every correct option (no partial credit)", () => {
    const seven = Object.fromEntries(
      spec.questions.map((q, i) => [q.id, i < 7 ? q.correctOptionIds : ["c"]]),
    );
    expect(gradeQuiz(spec, seven)).toMatchObject({ correct: 7, scorePercent: 70, passed: true });
    const six = Object.fromEntries(
      spec.questions.map((q, i) => [q.id, i < 6 ? q.correctOptionIds : ["c"]]),
    );
    expect(gradeQuiz(spec, six).passed).toBe(false);
    // Choosing only one of two correct options, or all options, is wrong.
    expect(gradeQuiz(spec, { q0: ["a"] }).incorrectQuestionIds).toContain("q0");
    expect(gradeQuiz(spec, { q0: ["a", "b", "c"] }).incorrectQuestionIds).toContain("q0");
  });

  it("finds every authoring problem, including a quiz with no correct option", () => {
    const bad: QuizSpec = {
      passMarkPercent: 0,
      maxAttempts: 0,
      questions: [
        { id: "q1", prompt: "x", options: [{ id: "a", text: "A" }], correctOptionIds: [] },
        {
          id: "q1",
          prompt: "y",
          options: [
            { id: "a", text: "A" },
            { id: "b", text: "B" },
          ],
          correctOptionIds: ["zzz"],
        },
      ],
    };
    const problems = quizProblems(bad).join("\n");
    expect(problems).toMatch(/pass mark/);
    expect(problems).toMatch(/Attempts/);
    expect(problems).toMatch(/at least two options/);
    expect(problems).toMatch(/at least one correct/);
    expect(problems).toMatch(/used twice/);
    expect(problems).toMatch(/does not match any option/);
    expect(assignmentProblems({ instructions: "short", submission: "text" })).toHaveLength(1);
  });
});

describe("quiz lessons over HTTP", () => {
  it("never sends the answer key before, during or after a non-final attempt", async () => {
    const s = setup();
    const a = await enrolled(s, "a@example.rw");
    const lesson = await a.api.get(`/courses/${COURSE}/lessons/${QUIZ}`);
    expect(lesson.status).toBe(200);
    expect(lesson.body.lesson.quiz.questions).toHaveLength(4);
    const raw = JSON.stringify(lesson.body);
    expect(raw).not.toMatch(/correctOptionIds|explanation|Input is information going/);
    expect(lesson.body.lesson.quizState.review).toBeUndefined();

    const wrong = await attempt(a.api, WRONG, s.key());
    expect(wrong.status).toBe(201);
    expect(wrong.body.result.passed).toBe(false);
    expect(JSON.stringify(wrong.body)).not.toMatch(/correctOptionIds|explanation/);
    const again = await a.api.get(`/courses/${COURSE}/lessons/${QUIZ}`);
    expect(JSON.stringify(again.body)).not.toMatch(/correctOptionIds|explanation/);

    // The public catalogue and the course outline never carry questions either.
    const detail = await s.t.api.get(`/api/v1/courses/${COURSE}`);
    expect(JSON.stringify(detail.body)).not.toMatch(/correctOptionIds|prompt|explanation/);
  });

  it("is not available without signing in or enrolling", async () => {
    const s = setup();
    expect((await s.t.api.get(`/api/v1/courses/${COURSE}/lessons/${QUIZ}`)).status).toBe(401);
    const l = await s.t.learner("b@example.rw");
    const api = s.as(l.cookie);
    const res = await api.get(`/courses/${COURSE}/lessons/${QUIZ}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("ENROLMENT_REQUIRED");
    const submit = await attempt(api, RIGHT, s.key());
    expect(submit.status).toBe(403);
    expect(s.t.quizAttempts.all).toHaveLength(0);
  });

  it("does not count a replayed submit twice", async () => {
    const s = setup();
    const a = await enrolled(s, "a@example.rw");
    const key = s.key();
    const first = await attempt(a.api, WRONG, key);
    const second = await attempt(a.api, WRONG, key);
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body.replayed).toBe(true);
    expect(second.body.result.attemptNumber).toBe(1);
    expect(s.t.quizAttempts.all).toHaveLength(1);
  });

  it("enforces the attempts cap and then reveals answers and explanations", async () => {
    const s = setup();
    const a = await enrolled(s, "a@example.rw");
    for (let i = 0; i < 3; i += 1) expect((await attempt(a.api, WRONG, s.key())).status).toBe(201);
    const blocked = await attempt(a.api, RIGHT, s.key());
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe("ATTEMPTS_EXHAUSTED");
    expect(s.t.quizAttempts.all).toHaveLength(3);
    const lesson = await a.api.get(`/courses/${COURSE}/lessons/${QUIZ}`);
    const review = lesson.body.lesson.quizState.review as {
      questionId: string;
      correctOptionIds: string[];
    }[];
    expect(review.find((r) => r.questionId === "hardware")?.correctOptionIds).toEqual(["a", "c"]);
  });

  it("keeps attempts private to each learner", async () => {
    const s = setup();
    const a = await enrolled(s, "a@example.rw");
    const b = await enrolled(s, "b@example.rw");
    await attempt(a.api, WRONG, s.key());
    const lessonB = await b.api.get(`/courses/${COURSE}/lessons/${QUIZ}`);
    expect(lessonB.body.lesson.quizState.attemptsUsed).toBe(0);
    // B reusing A's idempotency key must not return A's attempt.
    const key = s.t.quizAttempts.all[0]?.idempotencyKey ?? "";
    const res = await attempt(b.api, RIGHT, key);
    expect(res.status).toBe(201);
    expect(res.body.result.passed).toBe(true);
    expect(s.t.quizAttempts.all.filter((x) => x.userId === a.id)).toHaveLength(1);
  });

  it("rejects answers that are incomplete, unknown or malformed", async () => {
    const s = setup();
    const a = await enrolled(s, "a@example.rw");
    expect((await attempt(a.api, { saving: ["a"] }, s.key())).status).toBe(422);
    expect((await attempt(a.api, { ...RIGHT, ghost: ["a"] }, s.key())).status).toBe(422);
    expect((await attempt(a.api, { ...RIGHT, shutdown: ["zz"] }, s.key())).status).toBe(422);
    expect((await attempt(a.api, { ...RIGHT, saving: ["a", "b"] }, s.key())).status).toBe(422);
    expect((await attempt(a.api, RIGHT, "short")).status).toBe(400);
    expect(s.t.quizAttempts.all).toHaveLength(0);
  });

  it("cannot be completed from the browser, only by passing", async () => {
    const s = setup();
    const a = await enrolled(s, "a@example.rw");
    const forged = await a.api.put(`/courses/${COURSE}/lessons/${QUIZ}/progress`, {
      completed: true,
    });
    expect(forged.status).toBe(422);
    expect(forged.body.error.code).toBe("ASSESSED_LESSON");
  });
});

describe("course completion and competencies (L3)", () => {
  async function finishReadings(api: ReturnType<ReturnType<typeof setup>["as"]>) {
    for (const slug of READINGS)
      expect(
        (await api.put(`/courses/${COURSE}/lessons/${slug}/progress`, { completed: true })).status,
      ).toBe(200);
  }

  it("does not complete while a required quiz is unpassed, then completes on a pass", async () => {
    const s = setup();
    const a = await enrolled(s, "a@example.rw");
    await finishReadings(a.api);
    const mid = await a.api.get(`/courses/${COURSE}/enrolment`);
    expect(mid.body.enrolment.status).toBe("active");
    expect(mid.body.enrolment.progress.percent).toBeLessThan(100);

    // 3 of 4 right meets the 75% mark: that passes. 2 of 4 does not.
    const fail = await attempt(a.api, { ...WRONG, saving: ["a"], "input-output": ["a"] }, s.key());
    expect(fail.body.result.passed).toBe(false);
    expect((await a.api.get(`/courses/${COURSE}/enrolment`)).body.enrolment.status).toBe("active");

    const pass = await attempt(a.api, ONE_WRONG, s.key());
    expect(pass.body.result.passed).toBe(true);
    const done = await a.api.get(`/courses/${COURSE}/enrolment`);
    expect(done.body.enrolment.status).toBe("completed");
    expect(done.body.enrolment.progress.percent).toBe(100);
    expect(done.body.enrolment.competencies).toContain("Can tell hardware from software");
    // No more attempts once passed.
    expect((await attempt(a.api, RIGHT, s.key())).body.error.code).toBe("QUIZ_ALREADY_PASSED");
  });

  it("a forged progress row alone never completes a course", async () => {
    const s = setup();
    const a = await enrolled(s, "a@example.rw");
    await finishReadings(a.api);
    const quizLesson = s.t.catalogueData.lessons.find((l) => l.slug === QUIZ);
    s.t.progress.all.push({
      id: "forged",
      userId: a.id,
      courseId: quizLesson?.courseId ?? "",
      lessonId: quizLesson?.id ?? "",
      status: "completed",
      firstStartedAt: new Date(),
      lastActivityAt: new Date(),
      completedAt: new Date(),
    });
    const res = await a.api.get(`/courses/${COURSE}/enrolment`);
    expect(res.body.enrolment.progress.percent).toBeLessThan(100);
    expect(res.body.enrolment.status).toBe("active");
  });

  it("an unpublished quiz does not block completion", async () => {
    const s = setup();
    const a = await enrolled(s, "a@example.rw");
    const quizLesson = s.t.catalogueData.lessons.find((l) => l.slug === QUIZ);
    if (quizLesson !== undefined) quizLesson.status = "draft";
    await finishReadings(a.api);
    expect((await a.api.get(`/courses/${COURSE}/enrolment`)).body.enrolment.status).toBe(
      "completed",
    );
  });
});

describe("assignments", () => {
  const OFFICE = "office-and-productivity";
  const ASSIGN = "assignment-one-page-report";

  it("takes work, hides staff identity from the learner, and completes when accepted", async () => {
    const s = setup();
    const l = await s.t.learner("a@example.rw");
    const api = s.as(l.cookie);
    expect((await api.post(`/courses/${OFFICE}/enrol`)).status).toBe(201);
    const submit = await api.put(`/courses/${OFFICE}/lessons/${ASSIGN}/submission`, {
      text: "My report about the market.",
    });
    expect(submit.status).toBe(200);
    expect(submit.body.submission.status).toBe("submitted");
    expect(JSON.stringify(submit.body)).not.toMatch(/reviewedBy|userId/);

    const staff = await s.t.staff("e@example.rw", ["editor"]);
    const queue = await staff.get("/assignments?status=submitted");
    expect(queue.body.items).toHaveLength(1);
    expect(queue.body.items[0].learnerName).toBe("Test User");
    expect(JSON.stringify(queue.body)).not.toContain("a@example.rw");
    const id = queue.body.items[0].id as string;

    // Asking for changes needs a note.
    expect(
      (await staff.post(`/assignments/${id}/review`, { decision: "needs_revision" })).status,
    ).toBe(422);
    expect(
      (
        await staff.post(`/assignments/${id}/review`, {
          decision: "needs_revision",
          feedback: "Add a heading.",
        })
      ).status,
    ).toBe(204);
    const seen = await api.get(`/courses/${OFFICE}/lessons/${ASSIGN}`);
    expect(seen.body.lesson.submission).toMatchObject({
      status: "needs_revision",
      feedback: "Add a heading.",
    });

    // Resubmitting resets the review; accepting completes the lesson.
    await api.put(`/courses/${OFFICE}/lessons/${ASSIGN}/submission`, { text: "Better report." });
    expect((await staff.post(`/assignments/${id}/review`, { decision: "accepted" })).status).toBe(
      204,
    );
    const progress = await api.get(`/courses/${OFFICE}/enrolment`);
    expect(progress.body.enrolment.competencies).toContain(
      "Can produce a formatted one-page report",
    );
    // Accepted work cannot be replaced.
    expect(
      (await api.put(`/courses/${OFFICE}/lessons/${ASSIGN}/submission`, { text: "Sneaky change." }))
        .status,
    ).toBe(409);
  });

  it("checks the submission mode and the link scheme", async () => {
    const s = setup();
    const l = await s.t.learner("a@example.rw");
    const api = s.as(l.cookie);
    await api.post(`/courses/web-development-basics/enrol`);
    const path = `/courses/web-development-basics/lessons/assignment-your-first-page/submission`;
    expect((await api.put(path, { link: "https://example.com/page" })).status).toBe(422);
    expect((await api.put(path, { text: "x", link: "http://example.com" })).status).toBe(400);
    expect((await api.put(path, {})).status).toBe(400);
    expect((await api.put(path, { text: "<html></html>" })).status).toBe(200);
  });

  it("keeps the review queue to staff with the permission", async () => {
    const s = setup();
    const support = await s.t.staff("s@example.rw", ["support"]);
    expect((await support.get("/assignments")).status).toBe(403);
  });
});
