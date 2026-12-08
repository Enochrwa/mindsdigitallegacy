/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call -- supertest types response bodies as any */
import { describe, expect, it } from "vitest";
import { harness } from "../../testing/harness.js";

const content = {
  title: "Clinic appointment booking",
  sector: "Health",
  summary: "Patients book visits from their phones instead of queueing.",
  challenge: "Paper registers and long queues.",
  approach: "A small web app with SMS reminders.",
  result: "Average waiting time fell from 90 to 40 minutes.",
  evidenceUrl: "https://example.rw/clinic-booking",
  clientName: "Kigali Clinics Ltd",
};
const consent = {
  givenBy: "Grace Mukamana",
  givenOn: "2026-11-30",
  method: "email",
  reference: "Email of 30 November",
  allowsClientName: true,
};

async function setup() {
  const t = harness();
  const admin = await t.staff("admin@example.rw", ["admin"]);
  const editor = await t.staff("editor@example.rw", ["editor"]);
  const support = await t.staff("support@example.rw", ["support"]);
  const create = async (extra: object = {}) =>
    (await admin.post("/case-studies", { ...content, ...extra })).body.caseStudy;
  const withConsent = async (extra: object = {}, c: object = consent) => {
    const cs = await create(extra);
    const res = await admin.put(`/case-studies/${cs.id}`, { version: cs.version, consent: c });
    expect(res.status).toBe(200);
    return res.body.caseStudy;
  };
  return { t, admin, editor, support, create, withConsent };
}

describe("B5: case studies", () => {
  it("cannot be published without the client's consent, and says what is missing", async () => {
    const s = await setup();
    const cs = await s.create();
    const res = await s.admin.post(`/case-studies/${cs.id}/publish`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("NOT_PUBLISHABLE");
    expect(res.body.error.message).toContain("consent");
    expect(cs.publishProblems.join(" ")).toContain("consent");
    expect((await s.t.api.get("/api/v1/case-studies")).body.items).toEqual([]);
  });

  it("needs a result and checkable evidence even with consent", async () => {
    const s = await setup();
    const cs = await s.withConsent({ result: undefined, evidenceUrl: undefined });
    const res = await s.admin.post(`/case-studies/${cs.id}/publish`);
    expect(res.status).toBe(409);
    expect(res.body.error.message).toContain("result");
    expect(res.body.error.message).toContain("evidence");
  });

  it("publishes once consent, result and evidence are in place, and records who and when", async () => {
    const s = await setup();
    const cs = await s.withConsent();
    expect(cs.consent).toMatchObject({
      givenBy: "Grace Mukamana",
      method: "email",
      recordedBy: s.admin.id,
    });
    expect(cs.consent.recordedAt).toBeDefined();
    const res = await s.admin.post(`/case-studies/${cs.id}/publish`);
    expect(res.status).toBe(200);
    expect(res.body.caseStudy.status).toBe("published");
    expect(s.t.audit.events.some((e) => e.action === "admin.casestudy.publish")).toBe(true);
    const list = await s.t.api.get("/api/v1/case-studies");
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0].slug).toBe("clinic-appointment-booking");
    const one = await s.t.api.get("/api/v1/case-studies/clinic-appointment-booking");
    expect(one.body.caseStudy.clientName).toBe("Kigali Clinics Ltd");
  });

  it("never leaks internal fields on the public API", async () => {
    const s = await setup();
    const cs = await s.withConsent({ projectId: "507f1f77bcf86cd799439011" });
    await s.admin.post(`/case-studies/${cs.id}/publish`);
    const text = JSON.stringify([
      (await s.t.api.get("/api/v1/case-studies")).body,
      (await s.t.api.get("/api/v1/case-studies/clinic-appointment-booking")).body,
    ]);
    for (const secret of [
      "Grace Mukamana",
      "Email of 30 November",
      "507f1f77bcf86cd799439011",
      s.admin.id,
      "consent",
      "createdBy",
      "version",
      "recordedBy",
    ])
      expect(text).not.toContain(secret);
  });

  it("keeps the client anonymous when consent does not cover the name", async () => {
    const s = await setup();
    const cs = await s.withConsent({}, { ...consent, allowsClientName: false });
    await s.admin.post(`/case-studies/${cs.id}/publish`);
    const body = (await s.t.api.get("/api/v1/case-studies/clinic-appointment-booking")).body;
    expect(body.caseStudy).not.toHaveProperty("clientName");
    expect(JSON.stringify(body)).not.toContain("Kigali Clinics");
  });

  it("does not show drafts, by list or by address", async () => {
    const s = await setup();
    await s.withConsent();
    expect((await s.t.api.get("/api/v1/case-studies")).body.items).toEqual([]);
    expect((await s.t.api.get("/api/v1/case-studies/clinic-appointment-booking")).status).toBe(404);
    expect((await s.t.api.get("/api/v1/case-studies/NOT_A_SLUG")).status).toBe(400);
  });

  it("withdrawing consent unpublishes at once and cannot be undone by publishing again", async () => {
    const s = await setup();
    const cs = await s.withConsent();
    await s.admin.post(`/case-studies/${cs.id}/publish`);
    expect((await s.t.api.get("/api/v1/case-studies/clinic-appointment-booking")).status).toBe(200);
    const w = await s.admin.post(`/case-studies/${cs.id}/withdraw-consent`);
    expect(w.status).toBe(200);
    expect(w.body.caseStudy.status).toBe("draft");
    expect(w.body.caseStudy.consent.withdrawnAt).toBeDefined();
    expect((await s.t.api.get("/api/v1/case-studies/clinic-appointment-booking")).status).toBe(404);
    expect((await s.t.api.get("/api/v1/case-studies")).body.items).toEqual([]);
    const again = await s.admin.post(`/case-studies/${cs.id}/publish`);
    expect(again.status).toBe(409);
    const fresh = await s.admin.get(`/case-studies/${cs.id}`);
    const reconsent = await s.admin.put(`/case-studies/${cs.id}`, {
      version: fresh.body.caseStudy.version,
      consent,
    });
    expect(reconsent.status).toBe(409);
    expect(reconsent.body.error.code).toBe("CONSENT_WITHDRAWN");
  });

  it("an edit that would make a published case study incomplete is refused", async () => {
    const s = await setup();
    const cs = await s.withConsent();
    const pub = (await s.admin.post(`/case-studies/${cs.id}/publish`)).body.caseStudy;
    const res = await s.admin.put(`/case-studies/${cs.id}`, { version: pub.version, result: null });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("PUBLISHED_INCOMPLETE");
    const fine = await s.admin.put(`/case-studies/${cs.id}`, {
      version: pub.version,
      summary: "A clearer summary of the work.",
    });
    expect(fine.status).toBe(200);
  });

  it("accepts only https evidence links without credentials", async () => {
    const s = await setup();
    for (const evidenceUrl of [
      "http://example.rw",
      "javascript:alert(1)",
      "ftp://example.rw/x",
      "https://user:pw@example.rw",
      "not a url",
      "data:text/html,hi",
    ]) {
      const res = await s.admin.post("/case-studies", { ...content, evidenceUrl });
      expect(res.status, evidenceUrl).toBe(400);
    }
  });

  it("refuses a stale edit, an unknown field, and a consent date in the future", async () => {
    const s = await setup();
    const cs = await s.create();
    expect(
      (
        await s.admin.put(`/case-studies/${cs.id}`, {
          version: cs.version,
          title: "A new title here",
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await s.admin.put(`/case-studies/${cs.id}`, {
          version: cs.version,
          title: "Another title here",
        })
      ).status,
    ).toBe(409);
    expect(
      (await s.admin.put(`/case-studies/${cs.id}`, { version: 2, status: "published" })).status,
    ).toBe(400);
    const future = await s.admin.put(`/case-studies/${cs.id}`, {
      version: 2,
      consent: { ...consent, givenOn: "2999-01-01" },
    });
    expect(future.status).toBe(400);
  });

  it("gives repeated titles their own address", async () => {
    const s = await setup();
    const a = await s.create();
    const b = await s.create();
    expect(a.slug).toBe("clinic-appointment-booking");
    expect(b.slug).toBe("clinic-appointment-booking-2");
  });

  it("deletes only drafts", async () => {
    const s = await setup();
    const cs = await s.withConsent();
    await s.admin.post(`/case-studies/${cs.id}/publish`);
    expect((await s.admin.del(`/case-studies/${cs.id}`)).status).toBe(409);
    await s.admin.post(`/case-studies/${cs.id}/unpublish`);
    expect((await s.admin.del(`/case-studies/${cs.id}`)).status).toBe(204);
    expect((await s.admin.get(`/case-studies/${cs.id}`)).status).toBe(404);
  });

  it("is for admins and editors only", async () => {
    const s = await setup();
    expect((await s.editor.post("/case-studies", content)).status).toBe(201);
    expect((await s.support.get("/case-studies")).status).toBe(403);
    expect((await s.support.post("/case-studies", content)).status).toBe(403);
    expect((await s.t.api.get("/api/v1/admin/case-studies")).status).toBe(401);
  });

  it("returns a script tag in a title as plain text, never as markup", async () => {
    const s = await setup();
    const cs = await s.withConsent({ title: "<script>alert(1)</script> Clinic" });
    await s.admin.post(`/case-studies/${cs.id}/publish`);
    const res = await s.t.api.get("/api/v1/case-studies");
    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.body.items[0].title).toBe("<script>alert(1)</script> Clinic");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });
});
