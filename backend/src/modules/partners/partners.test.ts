/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment -- supertest types response bodies as any */
import { describe, expect, it } from "vitest";
import { CSRF, harness } from "../../testing/harness.js";
import { editProblems, publicView } from "./partners.rules.js";
import type { Partner } from "./partners.types.js";

const signed = { status: "signed", signedOn: "2026-12-01", signedByName: "Dr. Jean Mugisha" };

async function setup() {
  const t = harness();
  const admin = await t.staff("admin@example.rw", ["admin"]);
  const support = await t.staff("support@example.rw", ["support"]);
  const editor = await t.staff("editor@example.rw", ["editor"]);
  const create = async (extra: object = {}) => {
    const res = await admin.post("/partners", {
      name: "Kigali Tech College",
      profileType: "university_college",
      models: ["training"],
      contactName: "Dr. Jean Mugisha",
      contactEmail: "jean@college.example.rw",
      ...extra,
    });
    expect(res.status).toBe(201);
    return res.body.partner as Partner & { workingBlockers: string[] };
  };
  const sign = async (p: { id: string; version: number }) => {
    const res = await admin.put(`/partners/${p.id}`, { version: p.version, agreement: signed });
    expect(res.status).toBe(200);
    return res.body.partner as Partner;
  };
  return { t, admin, support, editor, create, sign };
}

describe("M1: partner records", () => {
  it("cannot be marked working without a signed agreement, and says why", async () => {
    const s = await setup();
    const p = await s.create();
    expect(p.status).toBe("prospect");
    expect(p.workingBlockers.join(" ")).toContain("agreement");
    for (const status of ["none", "drafted"] as const) {
      const a = await s.admin.put(`/partners/${p.id}`, {
        version: p.version,
        agreement: { status },
      });
      const res = await s.admin.put(`/partners/${p.id}`, {
        version: a.body.partner.version,
        status: "working",
      });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("NOT_ALLOWED");
      p.version = a.body.partner.version;
    }
  });

  it("can be marked working once the agreement is signed, with who and when", async () => {
    const s = await setup();
    const p = await s.sign(await s.create());
    const res = await s.admin.put(`/partners/${p.id}`, { version: p.version, status: "working" });
    expect(res.status).toBe(200);
    expect(res.body.partner.status).toBe("working");
    expect(res.body.partner.agreement.signedByName).toBe("Dr. Jean Mugisha");
    expect(res.body.partner.agreement.updatedBy).toBe(s.admin.id);
    expect(s.t.audit.events.some((e) => e.action === "admin.partner.update")).toBe(true);
  });

  it("a signed agreement needs the date and the signer; signing details need a signed status", async () => {
    const s = await setup();
    const p = await s.create();
    const noDate = await s.admin.put(`/partners/${p.id}`, {
      version: p.version,
      agreement: { status: "signed", signedByName: "Someone" },
    });
    expect(noDate.status).toBe(409);
    const stray = await s.admin.put(`/partners/${p.id}`, {
      version: p.version,
      agreement: { status: "drafted", signedOn: "2026-12-01", signedByName: "Someone" },
    });
    expect(stray.status).toBe(409);
  });

  it("keeps a working partner from losing its signed agreement", async () => {
    const s = await setup();
    const signedP = await s.sign(await s.create());
    const w = await s.admin.put(`/partners/${signedP.id}`, {
      version: signedP.version,
      status: "working",
    });
    const res = await s.admin.put(`/partners/${signedP.id}`, {
      version: w.body.partner.version,
      agreement: { status: "drafted" },
    });
    expect(res.status).toBe(409);
  });

  it("refuses work and payment notes until the agreement is signed, but allows plain notes", async () => {
    const s = await setup();
    const p = await s.create();
    for (const kind of ["work", "payment"]) {
      const res = await s.admin.post(`/partners/${p.id}/notes`, {
        kind,
        text: "Start on 5 January",
      });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("AGREEMENT_REQUIRED");
    }
    const plain = await s.admin.post(`/partners/${p.id}/notes`, { text: "Met on Tuesday." });
    expect(plain.status).toBe(201);
    await s.sign(plain.body.partner as { id: string; version: number });
    const work = await s.admin.post(`/partners/${p.id}/notes`, {
      kind: "work",
      text: "Start 5 January",
    });
    expect(work.status).toBe(201);
    expect(work.body.partner.notes).toHaveLength(2);
    expect(work.body.partner.notes[1].by).toBe(s.admin.id);
  });

  it("only admin may read or change partner records", async () => {
    const s = await setup();
    const p = await s.create();
    for (const who of [s.support, s.editor]) {
      expect((await who.get("/partners")).status).toBe(403);
      expect((await who.get(`/partners/${p.id}`)).status).toBe(403);
      expect(
        (
          await who.post("/partners", {
            name: "X Co",
            profileType: "employer",
            models: ["technical"],
          })
        ).status,
      ).toBe(403);
      expect((await who.post(`/partners/${p.id}/notes`, { text: "hi" })).status).toBe(403);
      expect((await who.del(`/partners/${p.id}`)).status).toBe(403);
    }
    expect(s.t.audit.events.filter((e) => e.action === "admin.partner.create")).toHaveLength(1);
  });

  it("rejects unknown fields and bad values", async () => {
    const s = await setup();
    expect(
      (
        await s.admin.post("/partners", {
          name: "A Co",
          profileType: "bogus",
          models: ["training"],
        })
      ).status,
    ).toBe(400);
    expect(
      (await s.admin.post("/partners", { name: "A Co", profileType: "employer", models: [] }))
        .status,
    ).toBe(400);
    expect(
      (
        await s.admin.post("/partners", {
          name: "A Co",
          profileType: "employer",
          models: ["training"],
          role: "admin",
        })
      ).status,
    ).toBe(400);
  });

  it("refuses a stale edit instead of overwriting a newer one", async () => {
    const s = await setup();
    const p = await s.create();
    expect(
      (await s.admin.put(`/partners/${p.id}`, { version: p.version, name: "New name" })).status,
    ).toBe(200);
    const stale = await s.admin.put(`/partners/${p.id}`, {
      version: p.version,
      name: "Older form",
    });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("STALE_VERSION");
  });

  it("links only partner inquiries, never other leads", async () => {
    const s = await setup();
    const p = await s.create();
    const post = (body: object) => s.t.api.post("/api/v1/leads").set(CSRF).send(body);
    const common = {
      fullName: "Grace Mukamana",
      email: "g@example.rw",
      consent: true,
      privacyNoticeVersion: "2026-11",
    };
    expect(
      (
        await post({
          ...common,
          kind: "partner_inquiry",
          partnerType: "University or college",
          message: "We would like to train together.",
        })
      ).status,
    ).toBe(201);
    expect(
      (await post({ ...common, kind: "contact", message: "Just a question for you." })).status,
    ).toBe(201);
    const [inquiry, contact] = s.t.growth.leads.rows;
    const bad = await s.admin.post(`/partners/${p.id}/leads`, { leadId: contact?.id });
    expect(bad.status).toBe(400);
    const ok = await s.admin.post(`/partners/${p.id}/leads`, { leadId: inquiry?.id });
    expect(ok.status).toBe(200);
    expect(ok.body.partner.leadIds).toEqual([inquiry?.id]);
    const again = await s.admin.post(`/partners/${p.id}/leads`, { leadId: inquiry?.id });
    expect(again.body.partner.leadIds).toHaveLength(1);
  });

  it("will not delete a working partner", async () => {
    const s = await setup();
    const p = await s.sign(await s.create());
    const w = await s.admin.put(`/partners/${p.id}`, { version: p.version, status: "working" });
    expect((await s.admin.del(`/partners/${p.id}`)).status).toBe(409);
    await s.admin.put(`/partners/${p.id}`, { version: w.body.partner.version, status: "paused" });
    expect((await s.admin.del(`/partners/${p.id}`)).status).toBe(204);
    expect((await s.admin.get(`/partners/${p.id}`)).status).toBe(404);
  });
});

describe("M1: public partner list", () => {
  it("shows nobody until working, signed, described and listed; then only the allow-listed fields", async () => {
    const s = await setup();
    const p = await s.sign(await s.create());
    const list = async () => (await s.t.api.get("/api/v1/partners")).body.items as object[];
    expect(await list()).toEqual([]);
    const w = await s.admin.put(`/partners/${p.id}`, { version: p.version, status: "working" });
    expect(await list()).toEqual([]);
    const noBlurb = await s.admin.put(`/partners/${p.id}`, {
      version: w.body.partner.version,
      listPublicly: true,
    });
    expect(noBlurb.status).toBe(409);
    const ok = await s.admin.put(`/partners/${p.id}`, {
      version: w.body.partner.version,
      listPublicly: true,
      publicBlurb: "Trains our learners in Kigali.",
    });
    expect(ok.status).toBe(200);
    const items = await list();
    expect(items).toEqual([
      {
        name: "Kigali Tech College",
        profile: "University or college",
        models: ["Training partner"],
        blurb: "Trains our learners in Kigali.",
      },
    ]);
    const raw = JSON.stringify((await s.t.api.get("/api/v1/partners")).body);
    for (const secret of ["jean@college", "Mugisha", p.id, "2026-12-01"])
      expect(raw).not.toContain(secret);
    // pausing takes it off the public page at once
    await s.admin.put(`/partners/${p.id}`, { version: ok.body.partner.version, status: "paused" });
    expect(await list()).toEqual([]);
  });

  it("publicView gates on every condition", () => {
    const base: Partner = {
      id: "1",
      name: "A",
      profileType: "employer",
      models: ["technical"],
      status: "working",
      agreement: { status: "signed", signedOn: "2026-12-01", signedByName: "X" },
      publicBlurb: "Hello there partner.",
      listPublicly: true,
      leadIds: [],
      notes: [],
      version: 1,
      createdBy: "u",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    expect(publicView(base)).not.toBeNull();
    expect(publicView({ ...base, status: "paused" })).toBeNull();
    expect(publicView({ ...base, listPublicly: false })).toBeNull();
    expect(publicView({ ...base, agreement: { status: "drafted" } })).toBeNull();
    expect(publicView({ ...base, publicBlurb: " " })).toBeNull();
    expect(editProblems(base, { status: "working" })).toEqual([]);
  });
});
