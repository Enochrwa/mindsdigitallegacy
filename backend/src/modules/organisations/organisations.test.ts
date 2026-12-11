/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- supertest types response bodies as any */
import { describe, expect, it } from "vitest";
import { CSRF, harness } from "../../testing/harness.js";

const COURSE = "introduction-to-computers";
const READINGS = [
  "what-is-a-computer",
  "hardware-and-software",
  "starting-and-shutting-down",
  "files-and-folders",
];

async function setup() {
  const t = harness({ env: { RATE_LIMIT_LEARNING_PER_MINUTE: "1000" } });
  const admin = await t.staff("admin@example.rw", ["admin"]);
  const support = await t.staff("support@example.rw", ["support"]);
  const as = (cookie: string) => ({
    get: (p: string) => t.api.get(`/api/v1${p}`).set("Cookie", cookie),
    post: (p: string, b: object = {}) =>
      t.api.post(`/api/v1${p}`).set(CSRF).set("Cookie", cookie).send(b),
    put: (p: string, b: object = {}) =>
      t.api.put(`/api/v1${p}`).set(CSRF).set("Cookie", cookie).send(b),
    del: (p: string) => t.api.delete(`/api/v1${p}`).set(CSRF).set("Cookie", cookie),
  });
  const org = async (extra: object = {}) => {
    const res = await admin.post("/organisations", {
      name: "Hope School",
      contactName: "Head Teacher",
      contactEmail: "head@hope.rw",
      courseSlugs: [COURSE],
      ...extra,
    });
    expect(res.status).toBe(201);
    return res.body.organisation.id as string;
  };
  const invite = async (orgId: string, emails: string[]) => {
    const res = await admin.post(`/organisations/${orgId}/invitations`, {
      entries: emails.map((email) => ({ email })),
    });
    expect(res.status).toBe(201);
    return res;
  };
  const tokenFor = (email: string): string =>
    t.mailer.sent
      .filter((m) => m.update === "organisation_invite" && m.to === email)
      .at(-1)
      ?.path?.replace("/organisation/invite/", "") ?? "";
  /** Registers a learner with this email, accepts the invitation and returns their handle. */
  const join = async (orgId: string, email: string, shareProgress: boolean, name = "Test User") => {
    await invite(orgId, [email]);
    const l = await t.learner(email, { displayName: name });
    const api = as(l.cookie);
    const res = await api.post(`/organisations/invitations/${tokenFor(email)}/accept`, {
      shareProgress,
    });
    expect(res.status).toBe(201);
    return { ...l, api, membershipId: res.body.membership.id as string };
  };
  const complete = async (api: ReturnType<typeof as>) => {
    for (const slug of READINGS)
      await api.put(`/courses/${COURSE}/lessons/${slug}/progress`, { completed: true });
    await api.post(`/courses/${COURSE}/lessons/computers-quiz/quiz-attempts`, {
      idempotencyKey: `key-${Math.random().toString(36).slice(2)}-1234`,
      answers: { "input-output": ["a"], hardware: ["a", "c"], saving: ["a"], shutdown: ["b"] },
    });
    await api.post(`/courses/${COURSE}/certificate`);
  };
  return { t, admin, support, as, org, invite, tokenFor, join, complete };
}

describe("B7: setting up an organisation", () => {
  it("is for staff with the organisations permissions only", async () => {
    const s = await setup();
    expect((await s.support.get("/organisations")).status).toBe(403);
    expect(
      (
        await s.support.post("/organisations", {
          name: "X Org",
          contactName: "Someone",
          contactEmail: "x@x.rw",
          courseSlugs: [COURSE],
        })
      ).status,
    ).toBe(403);
    expect((await s.t.api.get("/api/v1/admin/organisations")).status).toBe(401);
  });

  it("refuses a course that does not exist", async () => {
    const s = await setup();
    const res = await s.admin.post("/organisations", {
      name: "Hope School",
      contactName: "Head",
      contactEmail: "h@hope.rw",
      courseSlugs: ["no-such-course"],
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("UNKNOWN_COURSE");
  });

  it("only makes a verified, active account a manager", async () => {
    const s = await setup();
    const id = await s.org();
    expect(
      (await s.admin.post(`/organisations/${id}/managers`, { email: "nobody@hope.rw" })).status,
    ).toBe(400);
    await s.t.signUp("unverified@hope.rw", {}, { verify: false });
    expect(
      (await s.admin.post(`/organisations/${id}/managers`, { email: "unverified@hope.rw" })).status,
    ).toBe(400);
    await s.t.learner("head@hope.rw");
    expect(
      (await s.admin.post(`/organisations/${id}/managers`, { email: "head@hope.rw" })).status,
    ).toBe(201);
  });
});

describe("B7: invitations", () => {
  it("sends one mail per new address, skips duplicates and people already invited", async () => {
    const s = await setup();
    const id = await s.org();
    const first = await s.invite(id, ["a@hope.rw", "B@hope.rw", "a@hope.rw"]);
    expect(first.body).toMatchObject({ invited: 2, skipped: 0 });
    expect(s.t.mailer.sent.filter((m) => m.update === "organisation_invite")).toHaveLength(2);
    const again = await s.invite(id, ["a@hope.rw", "c@hope.rw"]);
    expect(again.body).toMatchObject({ invited: 1, skipped: 1 });
    expect(s.t.mailer.sent.filter((m) => m.update === "organisation_invite")).toHaveLength(3);
    expect(s.t.mailer.sent.find((m) => m.to === "b@hope.rw")?.subject).toBe("Hope School");
  });

  it("limits the size of one list and needs real addresses", async () => {
    const s = await setup();
    const id = await s.org();
    const many = Array.from({ length: 201 }, (_, i) => ({ email: `p${String(i)}@hope.rw` }));
    expect((await s.admin.post(`/organisations/${id}/invitations`, { entries: many })).status).toBe(
      400,
    );
    expect(
      (
        await s.admin.post(`/organisations/${id}/invitations`, {
          entries: [{ email: "not-an-email" }],
        })
      ).status,
    ).toBe(400);
    expect((await s.admin.post(`/organisations/${id}/invitations`, { entries: [] })).status).toBe(
      400,
    );
  });

  it("previews with the organisation and course names, and answers the same for any bad link", async () => {
    const s = await setup();
    const id = await s.org();
    await s.invite(id, ["a@hope.rw"]);
    const ok = await s.t.api.get(`/api/v1/organisations/invitations/${s.tokenFor("a@hope.rw")}`);
    expect(ok.status).toBe(200);
    expect(ok.body.organisationName).toBe("Hope School");
    expect(ok.body.courses).toHaveLength(1);
    expect(JSON.stringify(ok.body)).not.toContain("a@hope.rw");
    expect((await s.t.api.get(`/api/v1/organisations/invitations/${"z".repeat(43)}`)).status).toBe(
      404,
    );
  });

  it("can be sent again with a new link, which replaces the old one", async () => {
    const s = await setup();
    const id = await s.org();
    const res = await s.invite(id, ["a@hope.rw"]);
    const memberId = res.body.members[0].id as string;
    const old = s.tokenFor("a@hope.rw");
    expect((await s.admin.post(`/organisations/${id}/members/${memberId}/resend`)).status).toBe(
      202,
    );
    const fresh = s.tokenFor("a@hope.rw");
    expect(fresh).not.toBe(old);
    expect((await s.t.api.get(`/api/v1/organisations/invitations/${old}`)).status).toBe(404);
    expect((await s.t.api.get(`/api/v1/organisations/invitations/${fresh}`)).status).toBe(200);
  });

  it("stops working when withdrawn or expired", async () => {
    const s = await setup();
    const id = await s.org();
    const res = await s.invite(id, ["a@hope.rw", "b@hope.rw"]);
    const [a, b] = res.body.members as { id: string; email: string }[];
    expect((await s.admin.del(`/organisations/${id}/members/${a?.id}`)).status).toBe(204);
    expect(
      (await s.t.api.get(`/api/v1/organisations/invitations/${s.tokenFor("a@hope.rw")}`)).status,
    ).toBe(404);
    const mem = s.t.delivery.members as unknown as {
      all: Map<string, { id: string; expiresAt: Date }>;
    };
    const row = mem.all.get(b?.id ?? "");
    if (row) row.expiresAt = new Date(Date.now() - 1000);
    expect(
      (await s.t.api.get(`/api/v1/organisations/invitations/${s.tokenFor("b@hope.rw")}`)).status,
    ).toBe(404);
  });
});

describe("B7: joining, with consent", () => {
  it("needs a signed-in account whose address is the invited one", async () => {
    const s = await setup();
    const id = await s.org();
    await s.invite(id, ["a@hope.rw"]);
    const token = s.tokenFor("a@hope.rw");
    expect(
      (
        await s.t.api
          .post(`/api/v1/organisations/invitations/${token}/accept`)
          .set(CSRF)
          .send({ shareProgress: true })
      ).status,
    ).toBe(401);
    const other = await s.t.learner("someone-else@example.rw");
    const wrong = await s
      .as(other.cookie)
      .post(`/organisations/invitations/${token}/accept`, { shareProgress: true });
    expect(wrong.status).toBe(404);
    // The wrong account did not spend the invitation.
    expect((await s.t.api.get(`/api/v1/organisations/invitations/${token}`)).status).toBe(200);
  });

  it("requires an explicit yes or no, and enrols the learner in the group's courses", async () => {
    const s = await setup();
    const id = await s.org();
    await s.invite(id, ["a@hope.rw"]);
    const l = await s.t.learner("a@hope.rw");
    const api = s.as(l.cookie);
    const token = s.tokenFor("a@hope.rw");
    expect((await api.post(`/organisations/invitations/${token}/accept`, {})).status).toBe(400);
    expect(
      (await api.post(`/organisations/invitations/${token}/accept`, { shareProgress: "yes" }))
        .status,
    ).toBe(400);
    const ok = await api.post(`/organisations/invitations/${token}/accept`, {
      shareProgress: false,
    });
    expect(ok.status).toBe(201);
    expect(ok.body.membership).toMatchObject({ status: "joined", shareProgress: false });
    expect(ok.body.membership).not.toHaveProperty("tokenHash");
    const enrolment = await api.get(`/courses/${COURSE}/enrolment`);
    expect(enrolment.status).toBe(200);
    expect(enrolment.body.enrolment).toMatchObject({ status: "active" });
    expect(s.t.audit.events.some((e) => e.action === "organisation.join")).toBe(true);
  });

  it("accepting twice is harmless", async () => {
    const s = await setup();
    const id = await s.org();
    const j = await s.join(id, "a@hope.rw", true);
    const again = await j.api.post(`/organisations/invitations/${s.tokenFor("a@hope.rw")}/accept`, {
      shareProgress: false,
    });
    expect(again.status).toBe(201);
    expect(again.body.membership.shareProgress).toBe(true); // the first answer stands
  });

  it("opens a gated course for the group, and takes it back when the member leaves", async () => {
    const s = await setup();
    const course = s.t.catalogueData.courses.find((c) => c.slug === COURSE);
    if (course) course.unlockPolicy = { type: "code" };
    const id = await s.org();
    const j = await s.join(id, "a@hope.rw", true);
    const enrolment = s.t.enrolments.all as Map<
      string,
      { userId: string; access: { state: string; via?: string } }
    >;
    const row = [...enrolment.values()].find((e) => e.userId === j.id);
    expect(row?.access).toMatchObject({ state: "unlocked", via: "organisation" });
    expect((await j.api.del(`/organisations/memberships/${j.membershipId}`)).status).toBe(204);
    expect([...enrolment.values()].find((e) => e.userId === j.id)?.access.state).toBe("locked");
    expect(s.t.audit.events.some((e) => e.action === "organisation.leave")).toBe(true);
  });

  it("lets the member change their mind about sharing, and leave", async () => {
    const s = await setup();
    const id = await s.org();
    const j = await s.join(id, "a@hope.rw", true);
    const off = await j.api.put(`/organisations/memberships/${j.membershipId}/sharing`, {
      shareProgress: false,
    });
    expect(off.body.membership.shareProgress).toBe(false);
    const mine = await j.api.get("/organisations/mine");
    expect(mine.body.items[0]).toMatchObject({
      status: "joined",
      shareProgress: false,
      organisation: { name: "Hope School" },
    });
    // Someone else cannot change it.
    const other = await s.t.learner("other@example.rw");
    expect(
      (
        await s
          .as(other.cookie)
          .put(`/organisations/memberships/${j.membershipId}/sharing`, { shareProgress: true })
      ).status,
    ).toBe(404);
    expect(
      (await s.as(other.cookie).del(`/organisations/memberships/${j.membershipId}`)).status,
    ).toBe(404);
    expect((await j.api.del(`/organisations/memberships/${j.membershipId}`)).status).toBe(204);
    expect((await j.api.get("/organisations/mine")).body.items).toEqual([]);
  });

  it("staff can remove a member, which takes back the access the group gave", async () => {
    const s = await setup();
    const course = s.t.catalogueData.courses.find((c) => c.slug === COURSE);
    if (course) course.unlockPolicy = { type: "code" };
    const id = await s.org();
    const j = await s.join(id, "a@hope.rw", true);
    expect((await s.admin.del(`/organisations/${id}/members/${j.membershipId}`)).status).toBe(204);
    const row = [
      ...(
        s.t.enrolments.all as Map<string, { userId: string; access: { state: string } }>
      ).values(),
    ].find((e) => e.userId === j.id);
    expect(row?.access.state).toBe("locked");
  });
});

describe("B7: the report shows only what each member agreed to share", () => {
  it("names a sharing member with their results, and only counts the others", async () => {
    const s = await setup();
    const id = await s.org();
    const yes = await s.join(id, "yes@hope.rw", true, "Alice Uwase");
    const no = await s.join(id, "no@hope.rw", false, "Bob Habimana");
    await s.invite(id, ["pending@hope.rw"]);
    await s.complete(yes.api);
    await s.complete(no.api);
    await s.t.learner("head@hope.rw");
    await s.admin.post(`/organisations/${id}/managers`, { email: "head@hope.rw" });
    const head = s.as(await s.t.login("head@hope.rw"));

    const res = await head.get(`/organisations/${id}/report`);
    expect(res.status).toBe(200);
    const r = res.body.report;
    expect(r.members).toEqual({ pending: 1, joined: 2, sharing: 1, notSharing: 1 });
    expect(r.learners).toHaveLength(1);
    expect(r.learners[0]).toMatchObject({ displayName: "Alice Uwase", email: "yes@hope.rw" });
    expect(r.learners[0].courses[0]).toMatchObject({ slug: COURSE, status: "completed" });
    expect(r.learners[0].courses[0].quizzes[0]).toMatchObject({ passed: true, attempts: 1 });
    expect(r.learners[0].certificates[0]).toMatchObject({ valid: true });
    expect(r.totals).toEqual({ completions: 1, certificates: 1 });
    const text = JSON.stringify(res.body);
    for (const hidden of ["Bob Habimana", "no@hope.rw", "pending@hope.rw", no.id])
      expect(text).not.toContain(hidden);
    // A certificate's public id is not handed to the organisation: it would bypass "hidden".
    expect(text).not.toMatch(/publicId/);
  });

  it("changing the sharing choice changes the report straight away", async () => {
    const s = await setup();
    const id = await s.org();
    const m = await s.join(id, "a@hope.rw", false, "Alice Uwase");
    expect((await s.admin.get(`/organisations/${id}/report`)).body.report.learners).toEqual([]);
    await m.api.put(`/organisations/memberships/${m.membershipId}/sharing`, {
      shareProgress: true,
    });
    expect((await s.admin.get(`/organisations/${id}/report`)).body.report.learners).toHaveLength(1);
    await m.api.put(`/organisations/memberships/${m.membershipId}/sharing`, {
      shareProgress: false,
    });
    expect((await s.admin.get(`/organisations/${id}/report`)).body.report.learners).toEqual([]);
  });

  it("staff see the same consent-limited report as the organisation, not more", async () => {
    const s = await setup();
    const id = await s.org();
    await s.join(id, "no@hope.rw", false, "Bob Habimana");
    const res = await s.admin.get(`/organisations/${id}/report`);
    expect(JSON.stringify(res.body)).not.toContain("Bob Habimana");
    const detail = await s.admin.get(`/organisations/${id}`);
    expect(JSON.stringify(detail.body)).not.toMatch(/quiz|competenc|score/i);
  });

  it("a manager reads only the organisations they are listed on", async () => {
    const s = await setup();
    const a = await s.org({ name: "Org A" });
    const b = await s.org({ name: "Org B" });
    await s.t.learner("mgr@example.rw");
    await s.admin.post(`/organisations/${a}/managers`, { email: "mgr@example.rw" });
    const mgr = s.as(await s.t.login("mgr@example.rw"));
    expect((await mgr.get(`/organisations/${a}/report`)).status).toBe(200);
    expect((await mgr.get(`/organisations/${b}/report`)).status).toBe(404);
    expect((await mgr.get(`/organisations/${b}/report.csv`)).status).toBe(404);
    expect((await mgr.get("/organisations/managed")).body.items).toEqual([
      { id: a, name: "Org A" },
    ]);
    // An ordinary learner, a member, and an anonymous caller all get nothing.
    const learner = await s.t.learner("plain@example.rw");
    expect((await s.as(learner.cookie).get(`/organisations/${a}/report`)).status).toBe(404);
    const member = await s.join(a, "member@example.rw", true);
    expect((await member.api.get(`/organisations/${a}/report`)).status).toBe(404);
    expect((await s.t.api.get(`/api/v1/organisations/${a}/report`)).status).toBe(401);
    expect((await mgr.get("/organisations/not-an-id/report")).status).toBe(404);
  });

  it("stops a manager the moment they are removed, and for an archived organisation", async () => {
    const s = await setup();
    const id = await s.org();
    const mgr = await s.t.learner("mgr@example.rw");
    await s.admin.post(`/organisations/${id}/managers`, { email: "mgr@example.rw" });
    const api = s.as(mgr.cookie);
    expect((await api.get(`/organisations/${id}/report`)).status).toBe(200);
    await s.admin.patch(`/organisations/${id}`, { status: "archived" });
    expect((await api.get(`/organisations/${id}/report`)).status).toBe(404);
    await s.admin.patch(`/organisations/${id}`, { status: "active" });
    await s.admin.del(`/organisations/${id}/managers/${mgr.id}`);
    expect((await api.get(`/organisations/${id}/report`)).status).toBe(404);
  });

  it("downloads a CSV of sharing members that neutralises spreadsheet formulas", async () => {
    const s = await setup();
    const id = await s.org();
    await s.join(id, "a@hope.rw", true, "=cmd|' /C calc'!A0");
    await s.join(id, "b@hope.rw", false, "Hidden Person");
    await s.t.learner("mgr@example.rw");
    await s.admin.post(`/organisations/${id}/managers`, { email: "mgr@example.rw" });
    const mgr = s.as(await s.t.login("mgr@example.rw"));
    const res = await mgr.get(`/organisations/${id}/report.csv`);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.headers["cache-control"]).toContain("no-store");
    expect(res.text).toContain("'=cmd");
    expect(res.text).not.toContain("Hidden Person");
    const staffCsv = await s.admin.get(`/organisations/${id}/report.csv`);
    expect(staffCsv.status).toBe(200);
    expect(s.t.audit.events.some((e) => e.action === "admin.export")).toBe(true);
  });
});

describe("B7: account export and deletion", () => {
  it("includes the member's groups in their own export", async () => {
    const s = await setup();
    const id = await s.org();
    const j = await s.join(id, "a@hope.rw", true);
    const res = await j.api.get("/users/me/export");
    expect(res.status).toBe(200);
    expect(res.body.organisations).toEqual([
      expect.objectContaining({
        organisation: "Hope School",
        status: "joined",
        sharesProgress: true,
      }),
    ]);
  });

  it("forgets a person's memberships when their data is removed", async () => {
    const s = await setup();
    const id = await s.org();
    const j = await s.join(id, "a@hope.rw", true);
    const removed = await s.t.delivery.members.forgetUser(j.id);
    expect(removed).toBe(1);
    expect(await s.t.delivery.members.listForUser(j.id)).toEqual([]);
  });
});
