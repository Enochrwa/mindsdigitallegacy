import { describe, expect, it } from "vitest";
import { CSRF, PASSWORD, harness } from "../../testing/harness.js";

type H = ReturnType<typeof harness>;
const bodyOf = <T>(res: { body: unknown }): T => res.body as T;
const codeOf = (res: { body: unknown }): string =>
  (res.body as { error: { code: string } }).error.code;

/** Staff are created first: once the switch is on, the public form refuses people without an invitation. */
async function pilotOn(t: H, capacity = 30) {
  const admin = await t.staff("admin@example.rw");
  const stored = await t.growth.settings.get();
  const next = structuredClone(stored.settings);
  next.pilot = { inviteOnly: true, capacity };
  await t.growth.settings.save(next, stored.version, "test", new Date());
  return admin;
}

const register = (t: H, email: string, extra: Record<string, unknown> = {}) =>
  t.api.post("/api/v1/auth/register").send({
    email,
    password: PASSWORD,
    displayName: "Test User",
    username: `u${Math.random().toString(36).slice(2, 10)}`,
    country: "RW",
    categories: ["learner"],
    ageBracket: "16_plus",
    consent: true,
    privacyNoticeVersion: "2026-11",
    ...extra,
  });

/** Staff makes invitations through the real admin API. */
async function invite(
  admin: Awaited<ReturnType<typeof pilotOn>>,
  label = "Aline",
  extra: Record<string, unknown> = {},
) {
  const res = await admin.post("/pilot/invites", { entries: [{ label, ...extra }] });
  expect(res.status).toBe(201);
  const item = (res.body as { items: { id: string; code: string }[] }).items[0];
  if (item === undefined) throw new Error("no invite");
  return { admin, ...item };
}

describe("pilot sign-up by invitation", () => {
  it("leaves sign-up open when the pilot switch is off", async () => {
    const t = harness();
    expect((await register(t, "open@example.rw")).status).toBe(202);
    expect((await t.api.get("/api/v1/pilot")).body).toEqual({ inviteOnly: false, full: false });
  });

  it("refuses sign-up without an invitation, and a wrong code looks the same as no code", async () => {
    const t = harness();
    await pilotOn(t);
    const none = await register(t, "a@example.rw");
    const wrong = await register(t, "b@example.rw", { inviteCode: "ZZZZZZZZ" });
    const junk = await register(t, "c@example.rw", { inviteCode: "not a code!" });
    for (const res of [none, wrong, junk]) {
      expect(res.status).toBe(403);
      expect(codeOf(res)).toBe("INVITE_REQUIRED");
    }
    // The same words whichever way the code was wrong: nothing to learn by guessing.
    const text = (r: { body: unknown }): string =>
      bodyOf<{ error: { message: string } }>(r).error.message;
    expect(text(wrong)).toBe(text(none));
    expect(text(junk)).toBe(text(none));
    expect(t.users.all.size).toBe(1); // only the staff account made before the switch
  });

  it("admits one person per invitation and marks it used", async () => {
    const t = harness();
    const admin = await pilotOn(t);
    const inv = await invite(admin, "Aline");
    const ok = await register(t, "aline@example.rw", { inviteCode: inv.code.toLowerCase() });
    expect(ok.status).toBe(202);
    const used = [...t.pilotInvites.all.values()].find((i) => i.id === inv.id);
    expect(used?.status).toBe("used");
    expect(used?.usedBy).toBe(t.idOf("aline@example.rw"));
    const again = await register(t, "second@example.rw", { inviteCode: inv.code });
    expect(again.status).toBe(403);
    expect(codeOf(again)).toBe("INVITE_REQUIRED");
  });

  it("cannot be used to find out which emails have accounts or invitations", async () => {
    const t = harness();
    const admin = await pilotOn(t);
    const first = await invite(admin, "One");
    await register(t, "taken@example.rw", { inviteCode: first.code });
    const second = await invite(admin, "Two");
    // An existing address with a valid code gets the usual "check your email" answer and keeps the invitation.
    const existing = await register(t, "taken@example.rw", { inviteCode: second.code });
    expect(existing.status).toBe(202);
    expect([...t.pilotInvites.all.values()].find((i) => i.id === second.id)?.status).toBe("active");
    // A new address with the same code works afterwards.
    expect((await register(t, "new@example.rw", { inviteCode: second.code })).status).toBe(202);
  });

  it("gives the place back when the sign-up fails (username taken)", async () => {
    const t = harness();
    const admin = await pilotOn(t);
    await register(t, "x@example.rw", {
      inviteCode: (await invite(admin, "Xavier")).code,
      username: "samename",
    });
    const inv = await invite(admin, "Yvonne");
    const clash = await register(t, "y@example.rw", { inviteCode: inv.code, username: "samename" });
    expect(clash.status).toBe(409);
    expect([...t.pilotInvites.all.values()].find((i) => i.id === inv.id)?.status).toBe("active");
  });

  it("stops at the cohort capacity even with unused invitations left", async () => {
    const t = harness();
    const admin = await pilotOn(t, 1);
    const a = await invite(admin, "Alpha");
    const b = bodyOf<{ items: { code: string }[] }>(
      await a.admin.post("/pilot/invites", { entries: [{ label: "Bravo" }] }),
    ).items[0];
    expect((await register(t, "a@example.rw", { inviteCode: a.code })).status).toBe(202);
    const full = await register(t, "b@example.rw", { inviteCode: b?.code });
    expect(full.status).toBe(403);
    expect(codeOf(full)).toBe("COHORT_FULL");
    expect((await t.api.get("/api/v1/pilot")).body).toEqual({ inviteOnly: true, full: true });
  });

  it("honours revoked and expired invitations", async () => {
    const t = harness();
    const admin = await pilotOn(t);
    const revoked = await invite(admin, "Revoked");
    expect((await revoked.admin.post(`/pilot/invites/${revoked.id}/revoke`)).status).toBe(204);
    expect((await register(t, "r@example.rw", { inviteCode: revoked.code })).status).toBe(403);

    const expired = await revoked.admin.post("/pilot/invites", {
      entries: [{ label: "Expired", expiresInDays: 1 }],
    });
    const e = bodyOf<{ items: { id: string; code: string }[] }>(expired).items[0] ?? {
      id: "",
      code: "",
    };
    const row = t.pilotInvites.all.get(e.id);
    if (row === undefined) throw new Error("row");
    t.pilotInvites.all.set(e.id, { ...row, expiresAt: new Date(Date.now() - 1000) });
    expect((await register(t, "e@example.rw", { inviteCode: e.code })).status).toBe(403);
  });

  it("lets only one of two simultaneous sign-ups have a single invitation", async () => {
    const t = harness();
    const admin = await pilotOn(t);
    const inv = await invite(admin, "Race");
    const [one, two] = await Promise.all([
      register(t, "one@example.rw", { inviteCode: inv.code }),
      register(t, "two@example.rw", { inviteCode: inv.code }),
    ]);
    expect([one.status, two.status].sort()).toEqual([202, 403]);
    expect(t.users.all.size).toBe(2); // the staff account and one winner
  });

  it("checks a code publicly without revealing why a bad one is bad", async () => {
    const t = harness();
    const admin = await pilotOn(t);
    const inv = await invite(admin);
    const check = (code: string) =>
      t.api.post("/api/v1/pilot/invite/check").set(CSRF).send({ code });
    expect((await check(inv.code)).body).toEqual({ valid: true });
    expect((await check("ZZZZZZZZ")).body).toEqual({ valid: false });
    expect((await check("x")).body).toEqual({ valid: false });
  });
});

describe("pilot staff tools", () => {
  it("emails an invitation with fixed text and only to the stored address", async () => {
    const t = harness();
    const admin = await pilotOn(t);
    const inv = await invite(admin, "Mailed", { email: "Mailed@Example.rw" });
    expect((await inv.admin.post(`/pilot/invites/${inv.id}/send`)).status).toBe(204);
    const mail = t.mailer.sent.find((m) => m.kind === "pilot_invite");
    expect(mail).toMatchObject({ to: "mailed@example.rw", code: inv.code });
    const noEmail = await invite(admin, "NoMail");
    expect((await noEmail.admin.post(`/pilot/invites/${noEmail.id}/send`)).status).toBe(400);
  });

  it("keeps invitations away from learners and read-only staff", async () => {
    const t = harness();
    const learner = await t.learner("l@example.rw");
    expect(
      (await t.api.get("/api/v1/admin/pilot/summary").set("Cookie", learner.cookie)).status,
    ).toBe(403);
    const support = await t.staff("support@example.rw", ["support"]);
    expect((await support.get("/pilot/summary")).status).toBe(200);
    expect((await support.post("/pilot/invites", { entries: [{ label: "No" }] })).status).toBe(403);
  });

  it("validates input strictly and caps a batch", async () => {
    const t = harness();
    const admin = await t.staff("a@example.rw");
    expect((await admin.post("/pilot/invites", { entries: [] })).status).toBe(400);
    expect((await admin.post("/pilot/invites", { entries: [{ label: "x" }] })).status).toBe(400);
    expect(
      (await admin.post("/pilot/invites", { entries: [{ label: "Okay", extra: 1 }] })).status,
    ).toBe(400);
    const many = Array.from({ length: 51 }, (_, i) => ({ label: `Person ${String(i)}` }));
    expect((await admin.post("/pilot/invites", { entries: many })).status).toBe(400);
  });

  it("reports places left and writes an audit trail", async () => {
    const t = harness();
    const admin = await pilotOn(t, 5);
    const inv = await invite(admin, "Audit");
    await register(t, "audit@example.rw", { inviteCode: inv.code });
    const summary = bodyOf<object>(await inv.admin.get("/pilot/summary"));
    expect(summary).toMatchObject({ capacity: 5, admitted: 1, placesLeft: 4, counts: { used: 1 } });
    const actions = t.audit.events.map((e) => e.action);
    expect(actions).toContain("pilot.invite.create");
    expect(actions).toContain("pilot.admitted");
  });
});

describe("feedback", () => {
  it("needs a signed-in person and rejects unknown fields and foreign paths", async () => {
    const t = harness();
    const body = { category: "bug", message: "The lesson page does not load", path: "/learning" };
    expect((await t.api.post("/api/v1/feedback").set(CSRF).send(body)).status).toBe(401);
    const l = await t.learner("f@example.rw");
    const post = (b: object) =>
      t.api.post("/api/v1/feedback").set(CSRF).set("Cookie", l.cookie).send(b);
    expect((await post(body)).status).toBe(201);
    expect((await post({ ...body, path: "https://evil.example/x" })).status).toBe(400);
    expect((await post({ ...body, path: "//evil.example" })).status).toBe(400);
    expect((await post({ ...body, extra: true })).status).toBe(400);
    expect((await post({ ...body, message: "no" })).status).toBe(400);
    expect((await post({ ...body, rating: 6 })).status).toBe(400);
  });

  it("shows staff the message with the sender, lets them triage, and deletes with the account data", async () => {
    const t = harness();
    const l = await t.learner("g@example.rw");
    await t.api.post("/api/v1/feedback").set(CSRF).set("Cookie", l.cookie).send({
      category: "idea",
      rating: 4,
      message: "More videos in Kinyarwanda please",
      path: "/courses",
    });
    const support = await t.staff("s@example.rw", ["support"]);
    const list = (await support.get("/feedback")).body as {
      items: { id: string; user: { email: string }; status: string }[];
      summary: { total: number; ratingAverage: number };
    };
    expect(list.items[0]?.user.email).toBe("g@example.rw");
    expect(list.summary).toMatchObject({ total: 1, ratingAverage: 4 });
    const id = list.items[0]?.id ?? "";
    const patched = await support.patch(`/feedback/${id}`, { status: "resolved", note: "Planned" });
    expect(patched.status).toBe(200);
    expect(t.audit.events.some((e) => e.action === "admin.feedback.update")).toBe(true);
    const exported = bodyOf<{ feedback: { staffNote?: string }[] }>(
      await t.api.get("/api/v1/users/me/export").set("Cookie", l.cookie),
    );
    expect(exported.feedback).toHaveLength(1);
    expect(exported.feedback[0]?.staffNote).toBe("Planned");
  });
});

describe("readout endpoint", () => {
  it("answers with a plain readout and refuses learners", async () => {
    const t = harness();
    const admin = await t.staff("r@example.rw");
    const res = await admin.get("/pilot/readout?days=30");
    expect(res.status).toBe(200);
    const out = bodyOf<{ comparison: { verdict: string }; health: unknown[] }>(res);
    expect(out.comparison.verdict).toBe("no_experiment");
    expect(out.health.length).toBeGreaterThan(5);
    const l = await t.learner("lr@example.rw");
    expect((await t.api.get("/api/v1/admin/pilot/readout").set("Cookie", l.cookie)).status).toBe(
      403,
    );
    expect((await admin.get("/pilot/readout?days=0")).status).toBe(400);
  });
});
