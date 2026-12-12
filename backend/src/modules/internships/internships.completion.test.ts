/* eslint-disable @typescript-eslint/no-unsafe-member-access -- supertest types response bodies as any */
import { describe, expect, it } from "vitest";
import { CSRF, harness } from "../../testing/harness.js";
import { buildLetter } from "./internships.completion.js";
import { AGREEMENT_VERSION } from "./internships.types.js";

const IN_30_DAYS = new Date(Date.now() + 30 * 86_400_000).toISOString();
const STATEMENT =
  "I am a second-year student who has built two small web apps and I want supervised real-world practice.";

/** Admin, supervisor, an intern with a running placement, and two feedback entries (one private). */
async function setup() {
  const t = harness();
  const admin = await t.staff("admin@example.rw");
  const sup = await t.learner("sup@example.rw");
  t.setRoles("sup@example.rw", ["supervisor"]);
  const other = await t.learner("sup2@example.rw");
  t.setRoles("sup2@example.rw", ["supervisor"]);
  const created = await admin.post("/internships/postings", {
    title: "Web development intern",
    department: "software_web",
    summary: "Build real features with our engineers.",
    description:
      "Work on the MDL platform with a supervisor, learn code review and testing in a team.",
    requirements: ["Basic HTML and CSS"],
    learningGoals: ["Ship a feature to production"],
    mode: "hybrid",
    location: "Kigali",
    durationWeeks: 8,
    hoursPerWeek: 20,
    compensation: "unpaid",
    compensationNote: "",
    minAge: 16,
    slots: 2,
    supervisorIds: [sup.id, other.id],
    closesAt: IN_30_DAYS,
  });
  const posting = created.body.posting as { id: string; slug: string };
  await admin.post(`/internships/postings/${posting.id}/publish`);
  const ada = await t.learner("ada@example.rw");
  const applied = await t.api
    .post(`/api/v1/internships/${posting.slug}/apply`)
    .set(CSRF)
    .set("Cookie", ada.cookie)
    .send({
      statement: STATEMENT,
      links: [],
      under18: false,
      consent: true,
      privacyNoticeVersion: "2026-11",
    });
  const appId = applied.body.application.id as string;
  for (const to of ["shortlisted", "interview", "offered"])
    await admin.post(`/internships/applications/${appId}/transition`, { to });
  await t.api
    .post(`/api/v1/internships/applications/${appId}/accept`)
    .set(CSRF)
    .set("Cookie", ada.cookie)
    .send({ agreementVersion: AGREEMENT_VERSION });
  const placed = await admin.post(`/internships/applications/${appId}/place`, {
    supervisorId: sup.id,
    startsOn: "2027-02-01",
    endsOn: "2027-04-01",
  });
  const placementId = placed.body.placement.id as string;
  const feedback = (body: object) =>
    t.api
      .post(`/api/v1/supervisor/placements/${placementId}/feedback`)
      .set(CSRF)
      .set("Cookie", sup.cookie)
      .send(body);
  await feedback({ text: "Ada ships clean, well-tested code and asks good questions.", rating: 5 });
  await feedback({ text: "PRIVATE staff-only remark about punctuality", visibleToIntern: false });
  const end = (status: string) =>
    admin.post(`/internships/placements/${placementId}/end`, { status });
  const feedbackAt =
    [...t.internships.internshipPlacements.all.values()][0]?.feedback.map((f) =>
      f.at.toISOString(),
    ) ?? [];
  const body = {
    learningOutcomes: ["Wrote and reviewed pull requests", "Added automated tests to a feature"],
    projectLinks: ["https://github.com/mdl/platform/pull/12"],
    letterFeedbackAt: [feedbackAt[0]],
    letterShareable: true,
  };
  const supPut = (b: object, cookie = sup.cookie) =>
    t.api
      .put(`/api/v1/supervisor/placements/${placementId}/completion`)
      .set(CSRF)
      .set("Cookie", cookie)
      .send(b);
  const letter = (cookie: string, id = placementId, q = "") =>
    t.api.get(`/api/v1/internships/placements/${id}/completion-letter${q}`).set("Cookie", cookie);
  return { t, admin, sup, other, ada, placementId, end, body, supPut, letter, feedbackAt };
}

describe("M3: intern completion record and letter", () => {
  it("only a completed placement can have a completion record", async () => {
    const s = await setup();
    const early = await s.supPut(s.body);
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe("NOT_COMPLETED");
    await s.end("ended_early");
    expect((await s.supPut(s.body)).status).toBe(409);
  });

  it("the placement's supervisor records it; another supervisor cannot", async () => {
    const s = await setup();
    await s.end("completed");
    expect((await s.supPut(s.body, s.other.cookie)).status).toBe(404);
    expect((await s.supPut(s.body, s.ada.cookie)).status).toBe(403);
    const ok = await s.supPut(s.body);
    expect(ok.status).toBe(200);
    expect(ok.body.placement.completion.learningOutcomes).toHaveLength(2);
    expect(s.t.audit.events.some((e) => e.action === "internship.completion.record")).toBe(true);
  });

  it("staff with placement rights can record it too, and support staff cannot", async () => {
    const s = await setup();
    await s.end("completed");
    const support = await s.t.staff("support@example.rw", ["support"]);
    expect(
      (await support.put(`/internships/placements/${s.placementId}/completion`, s.body)).status,
    ).toBe(403);
    const res = await s.admin.put(`/internships/placements/${s.placementId}/completion`, s.body);
    expect(res.status).toBe(200);
    expect(res.body.placement.completion.projectLinks).toEqual([
      "https://github.com/mdl/platform/pull/12",
    ]);
  });

  it("validates input strictly: https links only, known feedback only, no unknown fields", async () => {
    const s = await setup();
    await s.end("completed");
    expect((await s.supPut({ ...s.body, projectLinks: ["http://insecure.example"] })).status).toBe(
      400,
    );
    expect((await s.supPut({ ...s.body, projectLinks: ["javascript:alert(1)"] })).status).toBe(400);
    expect((await s.supPut({ ...s.body, learningOutcomes: [] })).status).toBe(400);
    expect((await s.supPut({ ...s.body, extra: 1 })).status).toBe(400);
    const foreign = await s.supPut({ ...s.body, letterFeedbackAt: ["2020-01-01T00:00:00.000Z"] });
    expect(foreign.status).toBe(400);
  });

  it("the intern downloads their own letter, with no scores, private remarks or staff data", async () => {
    const s = await setup();
    await s.end("completed");
    await s.supPut({ ...s.body, letterFeedbackAt: s.feedbackAt }); // the private entry is picked too
    const res = await s.letter(s.ada.cookie);
    expect(res.status).toBe(200);
    const raw = JSON.stringify(res.body);
    expect(res.body.letter.internName).toBe("Test User");
    expect(res.body.letter.learningOutcomes).toContain("Wrote and reviewed pull requests");
    expect(raw).toContain("Ada ships clean");
    expect(raw).not.toContain("PRIVATE staff-only");
    expect(raw).not.toMatch(/rating|score|notes|sup@example|admin@example/i);
    const txt = await s.letter(s.ada.cookie, s.placementId, "?format=text");
    expect(txt.status).toBe(200);
    expect(txt.headers["content-type"]).toContain("text/plain");
    expect(txt.headers["content-disposition"]).toContain("attachment");
    expect(txt.text).toContain("not a guarantee of employment");
  });

  it("no letter until it is marked shareable, and never for someone else's placement", async () => {
    const s = await setup();
    await s.end("completed");
    expect((await s.letter(s.ada.cookie)).status).toBe(404); // no record yet
    await s.supPut({ ...s.body, letterShareable: false });
    expect((await s.letter(s.ada.cookie)).status).toBe(404); // not shareable
    expect(
      (await s.t.api.get("/api/v1/internships/placements/me").set("Cookie", s.ada.cookie)).body
        .items[0].letterReady,
    ).toBe(false);
    await s.supPut(s.body);
    expect(
      (await s.t.api.get("/api/v1/internships/placements/me").set("Cookie", s.ada.cookie)).body
        .items[0].letterReady,
    ).toBe(true);
    const eve = await s.t.learner("eve@example.rw");
    expect((await s.letter(eve.cookie)).status).toBe(404);
    expect(
      (await s.t.api.get(`/api/v1/internships/placements/${s.placementId}/completion-letter`))
        .status,
    ).toBe(401);
  });

  it("buildLetter refuses anything but a completed, shareable placement", async () => {
    const s = await setup();
    await s.end("completed");
    await s.supPut(s.body);
    const placement = [...s.t.internships.internshipPlacements.all.values()][0];
    const intern = s.t.users.all.get(s.ada.id);
    if (placement === undefined || intern === undefined) throw new Error("setup");
    expect(buildLetter(placement, null, intern, null)).not.toBeNull();
    expect(buildLetter({ ...placement, status: "ended_early" }, null, intern, null)).toBeNull();
    expect(buildLetter({ ...placement, completion: undefined }, null, intern, null)).toBeNull();
  });
});
