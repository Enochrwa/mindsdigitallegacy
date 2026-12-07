/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call -- supertest types response bodies as any */
import { describe, expect, it } from "vitest";
import { harness } from "../../testing/harness.js";

type H = ReturnType<typeof harness>;
type Staff = Awaited<ReturnType<H["staff"]>>;

const course = (slug: string) => ({
  slug,
  title: `Course ${slug}`,
  summary: "A summary that is long enough.",
  description: [{ type: "paragraph", text: "Hello." }],
  level: "beginner",
  language: "en",
  order: 50,
  tags: [],
  outcomes: ["Do a thing"],
  audience: "Everyone",
  prerequisiteIds: [],
  instructors: [],
  unlockPolicy: { type: "open" },
});

async function categoryId(a: Staff): Promise<string> {
  return a.get("/categories").then((r) => r.body.items[0].id as string);
}

/** A course with one published reading lesson, owned by whoever `a` is. */
async function makeCourse(a: Staff, slug: string) {
  const created = await a.post("/courses", { ...course(slug), categoryId: await categoryId(a) });
  expect(created.status).toBe(201);
  const id = created.body.course.id as string;
  const section = await a.post(`/courses/${id}/sections`, { title: "S" });
  const lesson = await a.post(`/courses/${id}/lessons`, {
    sectionId: section.body.section.id,
    slug: "intro",
    title: "Intro",
    summary: "A reading lesson summary.",
    kind: "reading",
    required: true,
    isPreview: false,
    body: [{ type: "paragraph", text: "Some text." }],
    resources: [],
  });
  expect(lesson.status).toBe(201);
  await a.post(`/lessons/${lesson.body.lesson.id}/status`, { status: "published" });
  return {
    id,
    lessonId: lesson.body.lesson.id as string,
    sectionId: section.body.section.id as string,
  };
}

describe("instructor ownership (L6)", () => {
  it("shows an instructor only their own courses and hides others as not found", async () => {
    const t = harness();
    const ann = await t.staff("ann@example.rw", ["instructor"]);
    const ben = await t.staff("ben@example.rw", ["instructor"]);
    const annCourse = await makeCourse(ann, "ann-course");
    const benCourse = await makeCourse(ben, "ben-course");

    const list = await ann.get("/courses");
    expect(list.body.items.map((c: { slug: string }) => c.slug)).toEqual(["ann-course"]);

    // IDOR: every route that takes an id of Ben's answers exactly as if it did not exist.
    const probes = [
      await ann.get(`/courses/${benCourse.id}`),
      await ann.put(`/courses/${benCourse.id}`, { summary: "Hijacked summary text." }),
      await ann.post(`/courses/${benCourse.id}/status`, { status: "archived" }),
      await ann.post(`/courses/${benCourse.id}/sections`, { title: "X" }),
      await ann.put(`/sections/${benCourse.sectionId}`, { title: "X" }),
      await ann.del(`/sections/${benCourse.sectionId}`),
      await ann.get(`/lessons/${benCourse.lessonId}`),
      await ann.put(`/lessons/${benCourse.lessonId}`, { title: "Hijacked" }),
      await ann.post(`/lessons/${benCourse.lessonId}/status`, { status: "draft" }),
      await ann.post(`/courses/${benCourse.id}/publish-all`, {}),
    ];
    const missing = await ann.get("/courses/does-not-exist-123");
    expect(missing.status).toBe(404);
    for (const r of probes)
      expect([r.status, r.body.error.code]).toEqual([404, missing.body.error.code]);
    // Ben's course is untouched.
    expect(t.catalogueData.courses.find((c) => c.id === benCourse.id)?.summary).toBe(
      "A summary that is long enough.",
    );
    expect((await ann.get(`/courses/${annCourse.id}`)).status).toBe(200);
  });

  it("makes the creator the owner and lets only full-rights staff reassign", async () => {
    const t = harness();
    const ann = await t.staff("ann@example.rw", ["instructor"]);
    const admin = await t.staff("admin@example.rw", ["admin"]);
    const c = await makeCourse(ann, "ann-course");
    expect(t.catalogueData.courses.find((x) => x.id === c.id)?.ownerId).toBe(ann.id);
    expect((await ann.put(`/courses/${c.id}/owner`, { ownerId: ann.id })).status).toBe(403);
    const moved = await admin.put(`/courses/${c.id}/owner`, { ownerId: admin.id });
    expect(moved.status).toBe(200);
    expect(moved.body.owner.name).toBeTruthy();
    // After the move Ann no longer reaches it.
    expect((await ann.get(`/courses/${c.id}`)).status).toBe(404);
    // A learner account cannot own a course.
    const learner = await t.learner("l@example.rw");
    expect((await admin.put(`/courses/${c.id}/owner`, { ownerId: learner.id })).status).toBe(422);
    expect(t.audit.events.some((e) => e.action === "admin.course.owner")).toBe(true);
  });

  it("keeps categories and the owner column visible to admins", async () => {
    const t = harness();
    const ann = await t.staff("ann@example.rw", ["instructor"]);
    const admin = await t.staff("admin@example.rw", ["admin"]);
    expect(
      (
        await ann.post("/categories", {
          slug: "mine",
          name: "Mine",
          description: "Own category",
          order: 1,
          visible: true,
        })
      ).status,
    ).toBe(403);
    await makeCourse(ann, "ann-course");
    const list = await admin.get("/courses");
    const row = list.body.items.find((c: { slug: string }) => c.slug === "ann-course");
    expect(row.owner).toMatchObject({ name: "Test User", staff: false, agreementOk: false });
  });

  it("refuses to publish an instructor's course without an agreement, and allows it with one", async () => {
    const t = harness();
    const ann = await t.staff("ann@example.rw", ["instructor"]);
    const admin = await t.staff("admin@example.rw", ["admin"]);
    const c = await makeCourse(ann, "ann-course");

    const refused = await ann.post(`/courses/${c.id}/status`, { status: "published" });
    expect(refused.status).toBe(422);
    expect(refused.body.error.code).toBe("AGREEMENT_REQUIRED");
    // The shortcut routes cannot get around the rule either.
    const all = await ann.post(`/courses/${c.id}/publish-all`, {});
    expect(all.body.result.courseLive).toBe(false);
    expect(all.body.result.problems.join(" ")).toMatch(/agreement/);
    const quick = await ann.post("/courses/quick", {
      title: "Quick one",
      categoryId: await categoryId(ann),
      level: "beginner",
      language: "en",
      unlockPolicy: { type: "open" },
      publish: true,
      sections: [],
    });
    expect([400, 422]).toContain(quick.status);
    expect(t.catalogueData.courses.find((x) => x.id === c.id)?.status).toBe("draft");

    // Only an administrator records agreements.
    expect((await ann.post(`/instructors/${ann.id}/agreements`, {})).status).toBe(403);
    const recorded = await admin.post(`/instructors/${ann.id}/agreements`, {
      note: "signed copy filed",
    });
    expect(recorded.status).toBe(201);
    expect(t.audit.events.some((e) => e.action === "admin.instructor.agreement")).toBe(true);
    const listed = await admin.get(`/instructors/${ann.id}/agreements`);
    expect(listed.body.items).toHaveLength(1);

    const ok = await ann.post(`/courses/${c.id}/status`, { status: "published" });
    expect(ok.status).toBe(200);
    expect(ok.body.course.status).toBe("published");
  });

  it("lets a course an administrator owns publish without an instructor agreement", async () => {
    const t = harness();
    const admin = await t.staff("admin@example.rw", ["admin"]);
    const c = await makeCourse(admin, "house-course");
    expect((await admin.post(`/courses/${c.id}/status`, { status: "published" })).status).toBe(200);
  });

  it("scopes assignment review to the instructor's own courses", async () => {
    const t = harness();
    const ann = await t.staff("ann@example.rw", ["instructor"]);
    const admin = await t.staff("admin@example.rw", ["admin"]);
    // Admin owns the seeded courses' work: Ann's queue is empty and she cannot review it.
    const learner = await t.learner("l@example.rw");
    await t.api
      .post("/api/v1/courses/office-and-productivity/enrol")
      .set("X-Requested-With", "mdl-web")
      .set("Cookie", learner.cookie);
    await t.api
      .put("/api/v1/courses/office-and-productivity/lessons/assignment-one-page-report/submission")
      .set("X-Requested-With", "mdl-web")
      .set("Cookie", learner.cookie)
      .send({ text: "My report." });
    const adminQueue = await admin.get("/assignments");
    expect(adminQueue.body.items).toHaveLength(1);
    expect((await ann.get("/assignments")).body.items).toHaveLength(0);
    const id = adminQueue.body.items[0].id as string;
    const res = await ann.post(`/assignments/${id}/review`, { decision: "accepted" });
    expect(res.status).toBe(404);
  });
});
