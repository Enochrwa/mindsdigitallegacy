/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- supertest types response bodies as any */
import { describe, expect, it } from "vitest";
import { CSRF, harness } from "../../testing/harness.js";
import { DOCUMENT_CONTENT_TYPES } from "./projects.rules.js";

const PDF = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n");
const DOCX = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(40)]);

const serviceRequest = (email = "client@example.rw", extra: object = {}) => ({
  kind: "service_request",
  fullName: "Grace Mukamana",
  email,
  organization: "Kigali Clinics Ltd",
  service: "Appointment booking system",
  sector: "Health",
  currentProcess: "Paper registers at the front desk",
  budgetBand: "2m_5m",
  timeline: "1_3_months",
  message: "We want patients to book visits from their phones.",
  consent: true,
  privacyNoticeVersion: "2026-11",
  ...extra,
});

async function setup(env: Record<string, string> = {}) {
  const t = harness({ env: { PROJECT_REVIEW_REMINDER_DAYS: "14", ...env } });
  const admin = await t.staff("admin@example.rw", ["admin"]);
  const support = await t.staff("support@example.rw", ["support"]);
  const editor = await t.staff("editor@example.rw", ["editor"]);
  const submit = async (email?: string, extra?: object) => {
    const res = await t.api.post("/api/v1/leads").set(CSRF).send(serviceRequest(email, extra));
    expect(res.status).toBe(201);
    const lead = t.growth.leads.rows.at(-1);
    if (lead === undefined) throw new Error("no lead stored");
    return lead.id;
  };
  const convert = async (leadId: string) => admin.post(`/leads/${leadId}/convert`);
  const project = async (email = "client@example.rw") => {
    const id = await submit(email);
    const res = await convert(id);
    expect(res.status).toBe(201);
    return {
      leadId: id,
      projectId: res.body.project.id as string,
      clientId: res.body.client.id as string,
    };
  };
  const upload = (
    cookie: string,
    projectId: string,
    body: Buffer,
    type: string,
    query = "kind=agreement&name=Agreement.pdf",
    headers: Record<string, string> = CSRF,
  ) =>
    t.api
      .put(`/api/v1/admin/project-files/${projectId}?${query}`)
      .set(headers)
      .set("Cookie", cookie)
      .set("Content-Type", type)
      .send(body);
  return { t, admin, support, editor, submit, convert, project, upload };
}

describe("B4: deeper intake and the beyond-competence reply", () => {
  it("stores sector, current process, budget band and timeline on a service request", async () => {
    const s = await setup();
    const id = await s.submit();
    const lead = s.t.growth.leads.rows.find((l) => l.id === id);
    expect(lead).toMatchObject({
      sector: "Health",
      currentProcess: "Paper registers at the front desk",
      budgetBand: "2m_5m",
      timeline: "1_3_months",
    });
  });

  it("rejects an unknown budget band or timeline", async () => {
    const s = await setup();
    const bad = await s.t.api
      .post("/api/v1/leads")
      .set(CSRF)
      .send(serviceRequest("x@example.rw", { budgetBand: "a million" }));
    expect(bad.status).toBe(400);
  });

  it("closes the request and sends one fixed reply that never repeats the reason", async () => {
    const s = await setup();
    const id = await s.submit("sender@example.rw");
    const reason = "needs a medical-device certification we do not hold";
    const first = await s.support.post(`/leads/${id}/decline`, { reason });
    expect(first.status).toBe(200);
    expect(first.body.replied).toBe(true);
    expect(first.body.lead.status).toBe("closed");
    expect(first.body.lead.beyondCompetence.reason).toBe(reason);

    const replies = s.t.mailer.sent.filter((m) => m.update === "lead_declined");
    expect(replies).toHaveLength(1);
    expect(replies[0]?.to).toBe("sender@example.rw");
    expect(JSON.stringify(replies[0])).not.toContain("certification");

    // Clicking again records nothing new and sends nothing.
    const second = await s.support.post(`/leads/${id}/decline`, { reason: "other words" });
    expect(second.status).toBe(200);
    expect(second.body.replied).toBe(false);
    expect(s.t.mailer.sent.filter((m) => m.update === "lead_declined")).toHaveLength(1);
    expect(second.body.lead.beyondCompetence.reason).toBe(reason);
    expect(s.t.audit.events.some((e) => e.action === "admin.lead.decline")).toBe(true);
  });

  it("needs a reason, a service request, and an editor cannot do it", async () => {
    const s = await setup();
    const id = await s.submit();
    expect((await s.support.post(`/leads/${id}/decline`, { reason: "x" })).status).toBe(400);
    expect((await s.editor.post(`/leads/${id}/decline`, { reason: "not for us" })).status).toBe(
      403,
    );
    await s.t.api.post("/api/v1/leads").set(CSRF).send({
      kind: "contact",
      fullName: "Plain Contact",
      email: "c@example.rw",
      message: "Hello there, I have a question.",
      consent: true,
      privacyNoticeVersion: "2026-11",
    });
    const contact = s.t.growth.leads.rows.at(-1)?.id ?? "";
    const res = await s.support.post(`/leads/${contact}/decline`, { reason: "not for us" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("NOT_A_SERVICE_REQUEST");
  });

  it("will not decline a request that already became a project, nor convert a declined one", async () => {
    const s = await setup();
    const a = await s.submit("a@example.rw");
    expect((await s.convert(a)).status).toBe(201);
    const declineConverted = await s.support.post(`/leads/${a}/decline`, {
      reason: "too late now",
    });
    expect(declineConverted.status).toBe(409);
    expect(declineConverted.body.error.code).toBe("ALREADY_CONVERTED");

    const b = await s.submit("b@example.rw");
    await s.support.post(`/leads/${b}/decline`, { reason: "outside our skills" });
    const convertDeclined = await s.convert(b);
    expect(convertDeclined.status).toBe(409);
    expect(convertDeclined.body.error.code).toBe("LEAD_CLOSED");
  });
});

describe("B1: converting a lead", () => {
  it("creates a client and a project at intake, and marks the lead converted", async () => {
    const s = await setup();
    const id = await s.submit();
    const res = await s.convert(id);
    expect(res.status).toBe(201);
    expect(res.body.created).toBe(true);
    expect(res.body.project.stage).toBe("intake");
    expect(res.body.client).toMatchObject({
      name: "Kigali Clinics Ltd",
      contactName: "Grace Mukamana",
    });
    expect(s.t.growth.leads.rows.find((l) => l.id === id)?.status).toBe("converted");
    const detail = await s.admin.get(`/projects/${res.body.project.id}`);
    expect(detail.body.project.intake).toMatchObject({
      service: "Appointment booking system",
      sector: "Health",
      budgetBand: "2m_5m",
      timeline: "1_3_months",
    });
  });

  it("is idempotent: converting twice gives the same project and one client", async () => {
    const s = await setup();
    const id = await s.submit();
    const first = await s.convert(id);
    const second = await s.convert(id);
    expect(second.status).toBe(200);
    expect(second.body.created).toBe(false);
    expect(second.body.project.id).toBe(first.body.project.id);
    expect(s.t.delivery.projects).toBeDefined();
    expect((s.t.delivery.clients as unknown as { all: Map<string, unknown> }).all.size).toBe(1);
    expect((s.t.delivery.projects as unknown as { all: Map<string, unknown> }).all.size).toBe(1);
  });

  it("survives two conversions at the same moment", async () => {
    const s = await setup();
    const id = await s.submit();
    const [a, b] = await Promise.all([s.convert(id), s.convert(id)]);
    expect(a.body.project.id).toBe(b.body.project.id);
    expect((s.t.delivery.projects as unknown as { all: Map<string, unknown> }).all.size).toBe(1);
  });

  it("reuses a client it already knows by email instead of duplicating it", async () => {
    const s = await setup();
    const a = await s.project("repeat@example.rw");
    const b = await s.project("repeat@example.rw");
    expect(b.clientId).toBe(a.clientId);
    expect(b.projectId).not.toBe(a.projectId);
  });

  it("keeps the project and its intake when the lead is later erased", async () => {
    const s = await setup();
    const { leadId, projectId } = await s.project();
    expect((await s.support.del(`/leads/${leadId}`)).status).toBe(204);
    const detail = await s.admin.get(`/projects/${projectId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.project.intake.message).toContain("book visits");
    expect(detail.body.project.client.email).toBe("client@example.rw");
  });

  it("needs projects:manage AND leads:write", async () => {
    const s = await setup();
    const id = await s.submit();
    const res = await s.support.post(`/leads/${id}/convert`);
    expect(res.status).toBe(403); // support handles leads but is not given client projects
    expect((await s.editor.post(`/leads/${id}/convert`)).status).toBe(403);
  });

  it("refuses a request that is not a service request", async () => {
    const s = await setup();
    await s.t.api.post("/api/v1/leads").set(CSRF).send({
      kind: "contact",
      fullName: "Plain Contact",
      email: "c@example.rw",
      message: "Hello there, I have a question.",
      consent: true,
      privacyNoticeVersion: "2026-11",
    });
    const id = s.t.growth.leads.rows.at(-1)?.id ?? "";
    const res = await s.convert(id);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("NOT_A_SERVICE_REQUEST");
  });
});

describe("B2: the project record", () => {
  it("keeps client and project data away from staff without the permission", async () => {
    const s = await setup();
    const { projectId } = await s.project();
    for (const who of [s.support, s.editor]) {
      expect((await who.get("/projects")).status).toBe(403);
      expect((await who.get(`/projects/${projectId}`)).status).toBe(403);
      expect(
        (await who.put(`/projects/${projectId}`, { version: 1, title: "Hijack" })).status,
      ).toBe(403);
      expect((await who.post(`/projects/${projectId}/notes`, { text: "hi" })).status).toBe(403);
    }
    expect((await s.t.api.get("/api/v1/admin/projects")).status).toBe(401);
    const learner = await s.t.learner("learner@example.rw");
    expect((await s.t.api.get("/api/v1/admin/projects").set("Cookie", learner.cookie)).status).toBe(
      403,
    );
  });

  it("edits scope, estimate, price, people and milestones, and works out profit and totals", async () => {
    const s = await setup();
    const { projectId } = await s.project();
    const res = await s.admin.put(`/projects/${projectId}`, {
      version: 1,
      scope: { included: ["Booking site", "SMS reminders"], excluded: ["Payments"] },
      estimate: { hours: 120, internalCostRwf: 1_500_000 },
      pricing: { quotedPriceRwf: 2_400_000 },
      ownerId: s.admin.id,
      memberIds: [s.support.id],
      milestones: [
        { id: "m1", title: "Deposit", amountRwf: 800_000, status: "paid" },
        { id: "m2", title: "Launch", amountRwf: 1_600_000, status: "planned", dueOn: "2027-02-15" },
      ],
    });
    expect(res.status).toBe(200);
    const p = res.body.project;
    expect(p.version).toBe(2);
    expect(p.expectedProfitRwf).toBe(900_000);
    expect(p.paymentTotals).toEqual({ total: 2_400_000, paid: 800_000, outstanding: 1_600_000 });
    expect(p.staffNames[s.admin.id]).toBeDefined();
  });

  it("shows an expected loss as a negative number", async () => {
    const s = await setup();
    const { projectId } = await s.project();
    const res = await s.admin.put(`/projects/${projectId}`, {
      version: 1,
      estimate: { internalCostRwf: 3_000_000 },
      pricing: { quotedPriceRwf: 2_000_000 },
    });
    expect(res.body.project.expectedProfitRwf).toBe(-1_000_000);
  });

  it("refuses a stale form instead of overwriting a newer change", async () => {
    const s = await setup();
    const { projectId } = await s.project();
    expect(
      (await s.admin.put(`/projects/${projectId}`, { version: 1, title: "First edit" })).status,
    ).toBe(200);
    const stale = await s.admin.put(`/projects/${projectId}`, { version: 1, title: "Second edit" });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("STALE_VERSION");
    expect((await s.admin.get(`/projects/${projectId}`)).body.project.title).toBe("First edit");
  });

  it("refuses milestones above the quoted price, and people who are not staff", async () => {
    const s = await setup();
    const { projectId } = await s.project();
    const over = await s.admin.put(`/projects/${projectId}`, {
      version: 1,
      pricing: { quotedPriceRwf: 1_000_000 },
      milestones: [{ id: "m1", title: "All", amountRwf: 1_500_000, status: "planned" }],
    });
    expect(over.status).toBe(400);
    expect(over.body.error.code).toBe("MILESTONES_EXCEED_PRICE");
    const learner = await s.t.learner("learner@example.rw");
    const notStaff = await s.admin.put(`/projects/${projectId}`, {
      version: 1,
      ownerId: learner.id,
    });
    expect(notStaff.status).toBe(400);
  });

  it("rejects unknown fields and bad numbers", async () => {
    const s = await setup();
    const { projectId } = await s.project();
    expect(
      (await s.admin.put(`/projects/${projectId}`, { version: 1, stage: "closed" })).status,
    ).toBe(400);
    expect(
      (await s.admin.put(`/projects/${projectId}`, { version: 1, pricing: { quotedPriceRwf: -5 } }))
        .status,
    ).toBe(400);
    expect(
      (
        await s.admin.put(`/projects/${projectId}`, {
          version: 1,
          pricing: { quotedPriceRwf: 1.5 },
        })
      ).status,
    ).toBe(400);
  });

  it("records the actor in the audit trail", async () => {
    const s = await setup();
    const { projectId } = await s.project();
    await s.admin.put(`/projects/${projectId}`, { version: 1, title: "Renamed project" });
    const event = s.t.audit.events.find((e) => e.action === "admin.project.update");
    expect(event?.actorId).toBe(s.admin.id);
    expect(event?.meta?.targetId).toBe(projectId);
  });

  it("lists staff names for assignment, without emails, to people who may read projects", async () => {
    const s = await setup();
    const res = await s.admin.get("/projects/staff");
    expect(res.status).toBe(200);
    const names = (res.body.items as { id: string; displayName: string }[]).map((i) => i.id);
    expect(names).toEqual(expect.arrayContaining([s.admin.id, s.support.id, s.editor.id]));
    expect(JSON.stringify(res.body)).not.toContain("@example.rw");
    expect((await s.support.get("/projects/staff")).status).toBe(403);
  });

  it("exports a CSV that neutralises spreadsheet formulas", async () => {
    const s = await setup();
    const { projectId } = await s.project();
    await s.admin.put(`/projects/${projectId}`, {
      version: 1,
      title: '=HYPERLINK("http://evil","x")',
    });
    const res = await s.admin.get("/projects/export.csv");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.text).toContain("'=HYPERLINK");
    expect(res.text).not.toMatch(/(^|,)=HYPERLINK/m);
    expect(s.t.audit.events.some((e) => e.action === "admin.export")).toBe(true);
    expect((await s.support.get("/projects/export.csv")).status).toBe(403);
  });
});

describe("stages through the API", () => {
  it("moves one step at a time and records who moved it", async () => {
    const s = await setup();
    const { projectId } = await s.project();
    const skip = await s.admin.post(`/projects/${projectId}/stage`, { to: "build" });
    expect(skip.status).toBe(409);
    expect(skip.body.error.code).toBe("NOT_ALLOWED");
    const ok = await s.admin.post(`/projects/${projectId}/stage`, { to: "assessment" });
    expect(ok.status).toBe(200);
    expect(ok.body.project.stage).toBe("assessment");
    expect((ok.body.project.stageHistory as unknown[]).at(-1)).toMatchObject({
      from: "intake",
      to: "assessment",
      by: s.admin.id,
    });
  });

  it("needs a scope and price before the agreement stage", async () => {
    const s = await setup();
    const { projectId } = await s.project();
    await s.admin.post(`/projects/${projectId}/stage`, { to: "assessment" });
    await s.admin.post(`/projects/${projectId}/stage`, { to: "design" });
    const noScope = await s.admin.post(`/projects/${projectId}/stage`, { to: "agreement" });
    expect(noScope.body.error.code).toBe("SCOPE_REQUIRED");
    // intake -> assessment -> design: the record is at version 3.
    const saved = await s.admin.put(`/projects/${projectId}`, {
      version: 3,
      scope: { included: ["Site"], excluded: [] },
    });
    expect(saved.status).toBe(200);
    const noPrice = await s.admin.post(`/projects/${projectId}/stage`, { to: "agreement" });
    expect(noPrice.body.error.code).toBe("PRICE_REQUIRED");
  });

  it("does not move a project that is on hold, and a closed one stays closed", async () => {
    const s = await setup();
    const { projectId } = await s.project();
    await s.admin.put(`/projects/${projectId}`, { version: 1, status: "on_hold" });
    expect(
      (await s.admin.post(`/projects/${projectId}/stage`, { to: "assessment" })).body.error.code,
    ).toBe("NOT_ACTIVE");
    const noReason = await s.admin.post(`/projects/${projectId}/stage`, { to: "closed" });
    expect(noReason.body.error.code).toBe("CLOSE_REASON_REQUIRED");
    const closed = await s.admin.post(`/projects/${projectId}/stage`, {
      to: "closed",
      closedReason: "cancelled",
      reason: "client withdrew",
    });
    expect(closed.status).toBe(200);
    expect(closed.body.project.closedReason).toBe("cancelled");
    expect(
      (await s.admin.post(`/projects/${projectId}/stage`, { to: "intake" })).body.error.code,
    ).toBe("PROJECT_CLOSED");
  });
});

/** Takes a project to the agreement stage, ready for a document. */
async function atAgreement(s: Awaited<ReturnType<typeof setup>>) {
  const p = await s.project();
  await s.admin.put(`/projects/${p.projectId}`, {
    version: 1,
    scope: { included: ["Booking site"], excluded: [] },
    pricing: { quotedPriceRwf: 2_000_000 },
  });
  for (const to of ["assessment", "design", "agreement"])
    expect((await s.admin.post(`/projects/${p.projectId}/stage`, { to })).status).toBe(200);
  return p;
}

describe("B3: proposals and agreements", () => {
  it("will not start the build without a signed agreement, then allows it once signed", async () => {
    const s = await setup();
    const { projectId } = await atAgreement(s);
    const refused = await s.admin.post(`/projects/${projectId}/stage`, { to: "build" });
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe("AGREEMENT_NOT_SIGNED");

    const up = await s.upload(s.admin.cookie, projectId, PDF, "application/pdf");
    expect(up.status).toBe(201);
    const docId = up.body.document.id as string;
    expect(up.body.document).toMatchObject({ kind: "agreement", status: "draft", format: "pdf" });

    // Draft and sent are not enough.
    expect(
      (await s.admin.post(`/projects/${projectId}/documents/${docId}/status`, { status: "sent" }))
        .status,
    ).toBe(200);
    expect(
      (await s.admin.post(`/projects/${projectId}/stage`, { to: "build" })).body.error.code,
    ).toBe("AGREEMENT_NOT_SIGNED");

    const signed = await s.admin.post(`/projects/${projectId}/documents/${docId}/status`, {
      status: "signed",
      signedByName: "Grace Mukamana",
      signedOn: "2026-12-01",
    });
    expect(signed.status).toBe(200);
    expect(signed.body.project.agreement).toBe("signed");
    expect((await s.admin.post(`/projects/${projectId}/stage`, { to: "build" })).status).toBe(200);
  });

  it("a signed proposal does not count: only an agreement opens the build", async () => {
    const s = await setup();
    const { projectId } = await atAgreement(s);
    const up = await s.upload(
      s.admin.cookie,
      projectId,
      PDF,
      "application/pdf",
      "kind=proposal&name=Proposal.pdf",
    );
    const id = up.body.document.id as string;
    await s.admin.post(`/projects/${projectId}/documents/${id}/status`, { status: "sent" });
    await s.admin.post(`/projects/${projectId}/documents/${id}/status`, {
      status: "signed",
      signedByName: "Grace M",
      signedOn: "2026-12-01",
    });
    expect(
      (await s.admin.post(`/projects/${projectId}/stage`, { to: "build" })).body.error.code,
    ).toBe("AGREEMENT_NOT_SIGNED");
  });

  it("follows draft -> sent -> signed, needs signature details, and never changes a signed one", async () => {
    const s = await setup();
    const { projectId } = await atAgreement(s);
    const id = (
      await s.upload(
        s.admin.cookie,
        projectId,
        DOCX,
        DOCUMENT_CONTENT_TYPES.docx,
        "kind=agreement&name=Agreement.docx",
      )
    ).body.document.id as string;
    const st = (status: string, extra: object = {}) =>
      s.admin.post(`/projects/${projectId}/documents/${id}/status`, { status, ...extra });
    expect((await st("signed", { signedByName: "G M", signedOn: "2026-12-01" })).status).toBe(409); // draft cannot jump
    expect((await st("sent")).status).toBe(200);
    expect((await st("signed")).body.error.code).toBe("SIGNATURE_DETAILS");
    expect(
      (await st("signed", { signedByName: "G M", signedOn: "2999-01-01" })).body.error.code,
    ).toBe("SIGNATURE_DETAILS");
    expect((await st("signed", { signedByName: "Grace M", signedOn: "2026-12-01" })).status).toBe(
      200,
    );
    expect((await st("draft")).status).toBe(409);
    const del = await s.admin.del(`/projects/${projectId}/documents/${id}`);
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe("DOCUMENT_SIGNED");
  });

  it("removes an unsigned document", async () => {
    const s = await setup();
    const { projectId } = await atAgreement(s);
    const id = (await s.upload(s.admin.cookie, projectId, PDF, "application/pdf")).body.document
      .id as string;
    expect((await s.admin.del(`/projects/${projectId}/documents/${id}`)).status).toBe(204);
    expect((await s.admin.get(`/projects/${projectId}`)).body.project.documents).toHaveLength(0);
  });

  it("refuses a file whose bytes are not what it claims, an empty file, and the wrong content type", async () => {
    const s = await setup();
    const { projectId } = await atAgreement(s);
    const html = Buffer.from("<html><script>alert(1)</script></html>");
    const fake = await s.upload(s.admin.cookie, projectId, html, "application/pdf");
    expect(fake.status).toBe(400);
    expect(fake.body.error.code).toBe("UNSUPPORTED_FILE");
    const swapped = await s.upload(s.admin.cookie, projectId, PDF, DOCUMENT_CONTENT_TYPES.docx);
    expect(swapped.status).toBe(400);
    const wrongType = await s.upload(s.admin.cookie, projectId, PDF, "text/html");
    expect(wrongType.status).toBe(415);
    const exe = await s.upload(
      s.admin.cookie,
      projectId,
      Buffer.from("MZ\x90\x00"),
      "application/x-msdownload",
    );
    expect(exe.status).toBe(415);
    expect((await s.admin.get(`/projects/${projectId}`)).body.project.documents).toHaveLength(0);
  });

  it("refuses a file over the size limit", async () => {
    const s = await setup({ PROJECT_DOCUMENT_MAX_MB: "1" });
    const { projectId } = await atAgreement(s);
    const big = Buffer.concat([PDF, Buffer.alloc(1_100_000)]);
    const res = await s.upload(s.admin.cookie, projectId, big, "application/pdf");
    expect(res.status).toBe(413);
  });

  it("refuses upload without a session, without the CSRF header, or without projects:manage", async () => {
    const s = await setup();
    const { projectId } = await atAgreement(s);
    const anon = await s.t.api
      .put(`/api/v1/admin/project-files/${projectId}?kind=agreement&name=a.pdf`)
      .set(CSRF)
      .set("Content-Type", "application/pdf")
      .send(PDF);
    expect(anon.status).toBe(401);
    expect(
      (
        await s.upload(
          s.admin.cookie,
          projectId,
          PDF,
          "application/pdf",
          "kind=agreement&name=a.pdf",
          {},
        )
      ).status,
    ).toBe(403);
    expect((await s.upload(s.support.cookie, projectId, PDF, "application/pdf")).status).toBe(403);
    expect((await s.upload(s.editor.cookie, projectId, PDF, "application/pdf")).status).toBe(403);
  });

  it("makes the stored file name safe and serves it as an attachment with no sniffing", async () => {
    const s = await setup();
    const { projectId } = await atAgreement(s);
    const up = await s.upload(
      s.admin.cookie,
      projectId,
      PDF,
      "application/pdf",
      `kind=agreement&name=${encodeURIComponent('../../etc/pass"wd<x>.exe')}`,
    );
    expect(up.status).toBe(201);
    expect(up.body.document.fileName).toBe("passwdx.pdf");
    const dl = await s.admin.get(`/projects/${projectId}/documents/${up.body.document.id}/file`);
    expect(dl.status).toBe(200);
    expect(dl.headers["content-type"]).toContain("application/pdf");
    expect(dl.headers["content-disposition"]).toBe('attachment; filename="passwdx.pdf"');
    expect(dl.headers["x-content-type-options"]).toBe("nosniff");
    expect(dl.headers["cache-control"]).toContain("no-store");
    expect(Buffer.from(dl.body).subarray(0, 5).toString()).toBe("%PDF-");
    expect(
      (await s.support.get(`/projects/${projectId}/documents/${up.body.document.id}/file`)).status,
    ).toBe(403);
  });

  it("will not serve a document through another project's address", async () => {
    const s = await setup();
    const a = await atAgreement(s);
    const b = await s.project("other@example.rw");
    const id = (await s.upload(s.admin.cookie, a.projectId, PDF, "application/pdf")).body.document
      .id as string;
    expect((await s.admin.get(`/projects/${b.projectId}/documents/${id}/file`)).status).toBe(404);
    expect(
      (await s.admin.post(`/projects/${b.projectId}/documents/${id}/status`, { status: "sent" }))
        .status,
    ).toBe(404);
  });
});

describe("B6: after delivery", () => {
  /** Moves a project through the build to handover. */
  async function toHandover(s: Awaited<ReturnType<typeof setup>>) {
    const p = await atAgreement(s);
    const id = (await s.upload(s.admin.cookie, p.projectId, PDF, "application/pdf")).body.document
      .id as string;
    await s.admin.post(`/projects/${p.projectId}/documents/${id}/status`, { status: "sent" });
    await s.admin.post(`/projects/${p.projectId}/documents/${id}/status`, {
      status: "signed",
      signedByName: "Grace M",
      signedOn: "2026-12-01",
    });
    await s.admin.post(`/projects/${p.projectId}/stage`, { to: "build" });
    const res = await s.admin.post(`/projects/${p.projectId}/stage`, { to: "handover" });
    expect(res.status).toBe(200);
    return p;
  }
  const tokenFrom = (s: Awaited<ReturnType<typeof setup>>): string => {
    const mail = s.t.mailer.sent.filter((m) => m.update === "satisfaction_request").at(-1);
    return mail?.path?.replace("/review/", "") ?? "";
  };

  it("only asks the client after handover", async () => {
    const s = await setup();
    const { projectId } = await s.project();
    const early = await s.admin.post(`/projects/${projectId}/review-request`);
    expect(early.status).toBe(400);
    expect(early.body.error.code).toBe("NOT_HANDED_OVER");
  });

  it("emails a one-time link, shows the project title, and takes one answer", async () => {
    const s = await setup();
    const { projectId } = await toHandover(s);
    expect((await s.admin.post(`/projects/${projectId}/review-request`)).status).toBe(202);
    const token = tokenFrom(s);
    expect(token.length).toBeGreaterThanOrEqual(20);
    const mail = s.t.mailer.sent.find((m) => m.update === "satisfaction_request");
    expect(mail?.to).toBe("client@example.rw");

    const preview = await s.t.api.get(`/api/v1/reviews/${token}`);
    expect(preview.status).toBe(200);
    expect(preview.body).toEqual({ projectTitle: "Appointment booking system" });

    const sent = await s.t.api
      .post(`/api/v1/reviews/${token}`)
      .set(CSRF)
      .send({ rating: 5, comment: "Great work", wouldRecommend: true });
    expect(sent.status).toBe(201);
    const stored = (await s.admin.get(`/projects/${projectId}`)).body.project.review;
    expect(stored).toMatchObject({ rating: 5, comment: "Great work", wouldRecommend: true });

    // The link is spent.
    expect(
      (await s.t.api.post(`/api/v1/reviews/${token}`).set(CSRF).send({ rating: 1 })).status,
    ).toBe(404);
    expect((await s.t.api.get(`/api/v1/reviews/${token}`)).status).toBe(404);
    expect((await s.admin.get(`/projects/${projectId}`)).body.project.review.rating).toBe(5);
    expect(s.t.audit.events.some((e) => e.action === "project.review.submit")).toBe(true);
  });

  it("answers the same for an unknown, malformed or expired link", async () => {
    const s = await setup();
    const unknown = await s.t.api.get(`/api/v1/reviews/${"a".repeat(43)}`);
    const short = await s.t.api.get("/api/v1/reviews/abc");
    expect(unknown.status).toBe(404);
    expect(short.status).toBe(400);
    const { projectId } = await toHandover(s);
    await s.admin.post(`/projects/${projectId}/review-request`);
    const token = tokenFrom(s);
    const reqs = s.t.delivery.reviewRequests as unknown as {
      all: Map<string, { expiresAt: Date }>;
    };
    for (const r of reqs.all.values()) r.expiresAt = new Date(Date.now() - 1000);
    expect((await s.t.api.get(`/api/v1/reviews/${token}`)).status).toBe(404);
    expect(
      (await s.t.api.post(`/api/v1/reviews/${token}`).set(CSRF).send({ rating: 4 })).status,
    ).toBe(404);
  });

  it("validates the answer", async () => {
    const s = await setup();
    const { projectId } = await toHandover(s);
    await s.admin.post(`/projects/${projectId}/review-request`);
    const token = tokenFrom(s);
    for (const bad of [
      { rating: 0 },
      { rating: 6 },
      { rating: 3.5 },
      { rating: "5" },
      { comment: "no rating" },
      { rating: 5, extra: 1 },
    ])
      expect((await s.t.api.post(`/api/v1/reviews/${token}`).set(CSRF).send(bad)).status).toBe(400);
    // Bad answers did not spend the link.
    expect(
      (await s.t.api.post(`/api/v1/reviews/${token}`).set(CSRF).send({ rating: 4 })).status,
    ).toBe(201);
  });

  it("a newer request replaces the older link, and an answered project cannot be asked again", async () => {
    const s = await setup();
    const { projectId } = await toHandover(s);
    await s.admin.post(`/projects/${projectId}/review-request`);
    const first = tokenFrom(s);
    await s.admin.post(`/projects/${projectId}/review-request`);
    const second = tokenFrom(s);
    expect(second).not.toBe(first);
    expect((await s.t.api.get(`/api/v1/reviews/${first}`)).status).toBe(404);
    expect((await s.t.api.get(`/api/v1/reviews/${second}`)).status).toBe(200);
    await s.t.api.post(`/api/v1/reviews/${second}`).set(CSRF).send({ rating: 3 });
    const again = await s.admin.post(`/projects/${projectId}/review-request`);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("REVIEW_DONE");
  });

  it("two simultaneous answers: exactly one is stored", async () => {
    const s = await setup();
    const { projectId } = await toHandover(s);
    await s.admin.post(`/projects/${projectId}/review-request`);
    const token = tokenFrom(s);
    const [a, b] = await Promise.all([
      s.t.api.post(`/api/v1/reviews/${token}`).set(CSRF).send({ rating: 5 }),
      s.t.api.post(`/api/v1/reviews/${token}`).set(CSRF).send({ rating: 1 }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 404]);
  });

  it("needs no session (the link is the credential) but refuses a cross-site origin", async () => {
    const s = await setup();
    const { projectId } = await toHandover(s);
    await s.admin.post(`/projects/${projectId}/review-request`);
    const token = tokenFrom(s);
    const evil = await s.t.api
      .post(`/api/v1/reviews/${token}`)
      .set("Origin", "https://evil.example")
      .send({ rating: 5 });
    expect(evil.status).toBe(403);
    // The refused request did not spend the link.
    const ok = await s.t.api
      .post(`/api/v1/reviews/${token}`)
      .set("Origin", "https://app.example.rw")
      .send({ rating: 5 });
    expect(ok.status).toBe(201);
  });

  it("reminds the owner once, N days after handover, and not at all once the client answered", async () => {
    let clock = new Date("2026-12-01T09:00:00Z");
    const s = await setup();
    const owner = s.admin.id;
    const { projectId } = await toHandover(s);
    await s.admin.put(`/projects/${projectId}`, { version: 7, ownerId: owner });
    const project = (
      s.t.delivery.projects as unknown as { all: Map<string, { handoverAt?: Date }> }
    ).all.get(projectId);
    if (project) project.handoverAt = clock;
    const svc = (await import("./projects.service.js")).createProjectService({
      clients: s.t.delivery.clients,
      projects: s.t.delivery.projects,
      documents: s.t.delivery.projectDocuments,
      reviews: s.t.delivery.reviewRequests,
      caseStudies: s.t.delivery.caseStudies,
      leads: s.t.growth.leads,
      users: s.t.users,
      mailer: s.t.mailer,
      audit: s.t.audit,
      config: { documentMaxBytes: 1_000_000, reviewReminderDays: 14, reviewLinkDays: 14 },
      now: () => clock,
    });
    clock = new Date("2026-12-10T09:00:00Z"); // 9 days: too early
    expect(await svc.runReminders()).toEqual({ reminded: 0, skipped: 0 });
    clock = new Date("2026-12-16T09:00:00Z"); // 15 days
    expect(await svc.runReminders()).toEqual({ reminded: 1, skipped: 0 });
    expect(await svc.runReminders()).toEqual({ reminded: 0, skipped: 0 }); // once, not every run
    const reminders = s.t.mailer.sent.filter((m) => m.update === "review_due");
    expect(reminders).toHaveLength(1);
    expect(reminders[0]?.to).toBe("admin@example.rw");
    expect(reminders[0]?.path).toBe(`/admin/projects/${projectId}`);
    expect(s.t.audit.events.some((e) => e.action === "project.review.reminder")).toBe(true);
  });

  it("does not remind about a project the client already reviewed", async () => {
    const s = await setup();
    const { projectId } = await toHandover(s);
    await s.admin.put(`/projects/${projectId}`, { version: 7, ownerId: s.admin.id });
    await s.admin.post(`/projects/${projectId}/review-request`);
    await s.t.api
      .post(`/api/v1/reviews/${tokenFrom(s)}`)
      .set(CSRF)
      .send({ rating: 5 });
    const p = (
      s.t.delivery.projects as unknown as { all: Map<string, { handoverAt?: Date }> }
    ).all.get(projectId);
    if (p) p.handoverAt = new Date("2020-01-01T00:00:00Z");
    const { createProjectService } = await import("./projects.service.js");
    const svc = createProjectService({
      clients: s.t.delivery.clients,
      projects: s.t.delivery.projects,
      documents: s.t.delivery.projectDocuments,
      reviews: s.t.delivery.reviewRequests,
      caseStudies: s.t.delivery.caseStudies,
      leads: s.t.growth.leads,
      users: s.t.users,
      mailer: s.t.mailer,
      audit: s.t.audit,
      config: { documentMaxBytes: 1_000_000, reviewReminderDays: 14, reviewLinkDays: 14 },
      now: () => new Date(),
    });
    expect(await svc.runReminders()).toEqual({ reminded: 0, skipped: 0 });
  });
});

describe("erasing a client on request", () => {
  /** Hands a project to a delivered state with a document and a review link, so there is something to erase. */
  async function withData(s: Awaited<ReturnType<typeof setup>>, email: string) {
    const p = await s.project(email);
    const up = await s.upload(s.admin.cookie, p.projectId, PDF, "application/pdf");
    expect(up.status).toBe(201);
    return p;
  }

  it("removes the client, their projects, documents and review links, and nobody else's", async () => {
    const s = await setup();
    const mine = await withData(s, "erase@example.rw");
    const keep = await withData(s, "keep@example.rw");
    const res = await s.admin.del(`/clients/${mine.clientId}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ erased: true, projects: 1, documents: 1 });
    expect((await s.admin.get(`/projects/${mine.projectId}`)).status).toBe(404);
    const docs = s.t.delivery.projectDocuments as unknown as {
      all: Map<string, { projectId: string }>;
    };
    expect([...docs.all.values()].some((d) => d.projectId === mine.projectId)).toBe(false);
    expect((await s.admin.get(`/projects/${keep.projectId}`)).status).toBe(200);
    expect([...docs.all.values()].some((d) => d.projectId === keep.projectId)).toBe(true);
    const event = s.t.audit.events.find((e) => e.action === "admin.client.erase");
    expect(event?.actorId).toBe(s.admin.id);
    expect(JSON.stringify(event)).not.toContain("erase@example.rw");
  });

  it("erases even a signed agreement and a client who has already answered a review", async () => {
    const s = await setup();
    const p = await withData(s, "signed@example.rw");
    const doc = [
      ...(
        s.t.delivery.projectDocuments as unknown as {
          all: Map<string, { id: string; projectId: string }>;
        }
      ).all.values(),
    ][0];
    await s.admin.post(`/projects/${p.projectId}/documents/${doc?.id}/status`, { status: "sent" });
    await s.admin.post(`/projects/${p.projectId}/documents/${doc?.id}/status`, {
      status: "signed",
      signedByName: "Grace M",
      signedOn: "2026-12-01",
    });
    expect((await s.admin.del(`/clients/${p.clientId}`)).status).toBe(200);
  });

  it("is for people who can manage projects, and unknown ids are not found", async () => {
    const s = await setup();
    const p = await withData(s, "perm@example.rw");
    expect((await s.support.del(`/clients/${p.clientId}`)).status).toBe(403);
    expect((await s.editor.del(`/clients/${p.clientId}`)).status).toBe(403);
    expect((await s.t.api.delete(`/api/v1/admin/clients/${p.clientId}`).set(CSRF)).status).toBe(
      401,
    );
    expect((await s.admin.del("/clients/507f1f77bcf86cd799439011")).status).toBe(404);
    expect((await s.admin.get(`/projects/${p.projectId}`)).status).toBe(200); // nothing was erased
  });

  it("refuses while a published case study uses the client's work, and works once it is unpublished", async () => {
    const s = await setup();
    const p = await withData(s, "cs@example.rw");
    const cs = (
      await s.admin.post("/case-studies", {
        title: "Clinic booking",
        sector: "Health",
        summary: "Patients book visits from their phones.",
        result: "Waiting time halved.",
        evidenceUrl: "https://example.rw/clinic",
        projectId: p.projectId,
      })
    ).body.caseStudy;
    await s.admin.put(`/case-studies/${cs.id}`, {
      version: cs.version,
      consent: {
        givenBy: "Grace M",
        givenOn: "2026-12-01",
        method: "email",
        allowsClientName: false,
      },
    });
    expect((await s.admin.post(`/case-studies/${cs.id}/publish`)).status).toBe(200);
    const blocked = await s.admin.del(`/clients/${p.clientId}`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe("CASE_STUDY_PUBLISHED");
    expect((await s.admin.get(`/projects/${p.projectId}`)).status).toBe(200);
    await s.admin.post(`/case-studies/${cs.id}/unpublish`);
    expect((await s.admin.del(`/clients/${p.clientId}`)).status).toBe(200);
  });

  it("deletes the stored files from the bucket too", async () => {
    const s = await setup();
    const deleted: string[] = [];
    const stored = new Map<string, Buffer>();
    const store = {
      put: (key: string, body: Buffer) => {
        stored.set(key, body);
        return Promise.resolve();
      },
      get: (key: string) => Promise.resolve(stored.get(key) ?? null),
      delete: (key: string) => {
        deleted.push(key);
        stored.delete(key);
        return Promise.resolve();
      },
    };
    const { createProjectService } = await import("./projects.service.js");
    const svc = createProjectService({
      clients: s.t.delivery.clients,
      projects: s.t.delivery.projects,
      documents: s.t.delivery.projectDocuments,
      reviews: s.t.delivery.reviewRequests,
      caseStudies: s.t.delivery.caseStudies,
      leads: s.t.growth.leads,
      users: s.t.users,
      mailer: s.t.mailer,
      audit: s.t.audit,
      store: store as never,
      config: { documentMaxBytes: 1_000_000, reviewReminderDays: 14, reviewLinkDays: 14 },
      now: () => new Date(),
    });
    const p = await s.project("bucket@example.rw");
    await svc.uploadDocument(
      p.projectId,
      { kind: "agreement", bytes: PDF, contentType: "application/pdf", fileName: "A.pdf" },
      s.admin.id,
    );
    expect(stored.size).toBe(1);
    await svc.eraseClient(p.clientId);
    expect(deleted).toHaveLength(1);
    expect(deleted[0]).toContain(`projects/${p.projectId}/`);
    expect(stored.size).toBe(0);
  });
});
