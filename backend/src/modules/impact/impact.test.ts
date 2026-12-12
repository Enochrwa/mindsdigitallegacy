/* eslint-disable @typescript-eslint/no-unsafe-member-access -- supertest types response bodies as any */
import { describe, expect, it } from "vitest";
import { toCsv } from "../admin/admin.shared.js";
import { harness } from "../../testing/harness.js";
import { computeImpact, isDelivered, isInUse, reportRows } from "./impact.rules.js";
import type { ImpactInput, ProjectFact } from "./impact.rules.js";

const NOW = new Date("2026-12-12T10:00:00Z");
const proj = (over: Partial<ProjectFact> = {}): ProjectFact => ({
  clientId: "c1",
  stage: "build",
  status: "active",
  issueNotes: 0,
  ...over,
});
const input = (over: Partial<ImpactInput> = {}): ImpactInput => ({
  now: NOW,
  projects: [],
  courses: { active: 0, completed: 0, withdrawn: 0 },
  certificates: { valid: 0, competencies: [] },
  interns: { accepted: 0, completed: 0, withOutcomes: 0, projectLinks: 0 },
  partners: { prospect: 0, in_talks: 0, working: 0, paused: 0, ended: 0 },
  entries: [],
  truncated: [],
  ...over,
});
const figure = (r: ReturnType<typeof computeImpact>, key: string) => {
  const f = r.sections.flatMap((s) => s.figures).find((x) => x.key === key);
  if (f === undefined) throw new Error(`no figure ${key}`);
  return f;
};

describe("M2: impact calculations", () => {
  it("counts delivered systems, systems in use and distinct clients by hand-checked data", () => {
    const projects = [
      proj({ clientId: "a", stage: "handover" }),
      proj({ clientId: "a", stage: "support" }),
      proj({ clientId: "b", stage: "closed", closedReason: "completed" }),
      proj({ clientId: "c", stage: "closed", closedReason: "cancelled" }),
      proj({ clientId: "d", stage: "build" }),
      proj({ clientId: "e", stage: "support", status: "cancelled" }),
    ];
    const r = computeImpact(input({ projects }));
    expect(figure(r, "systems_delivered").value).toBe(3);
    expect(figure(r, "systems_in_use").value).toBe(2);
    expect(figure(r, "clients_served").value).toBe(2); // a and b
    expect(isDelivered(proj({ stage: "design" }))).toBe(false);
    expect(isInUse(proj({ stage: "closed", closedReason: "completed" }))).toBe(false);
  });

  it("averages ratings and recommendation only over answered reviews, and shows no data as null not zero", () => {
    const empty = computeImpact(input({ projects: [proj()] }));
    expect(figure(empty, "satisfaction_avg").value).toBeNull();
    expect(figure(empty, "would_recommend").value).toBeNull();
    expect(figure(empty, "completion_rate").value).toBeNull();
    expect(figure(empty, "time_saved").value).toBeNull();
    const r = computeImpact(
      input({
        projects: [
          proj({ rating: 5, wouldRecommend: true }),
          proj({ rating: 4, wouldRecommend: true }),
          proj({ rating: 2, wouldRecommend: false }),
          proj(), // no review: must not drag the average down
        ],
      }),
    );
    expect(figure(r, "satisfaction_avg").value).toBe(3.67);
    expect(figure(r, "would_recommend").value).toBeCloseTo(66.7, 1);
    expect(figure(r, "low_ratings").value).toBe(1);
  });

  it("learning figures: completion rate, certificates, distinct competencies ignoring case", () => {
    const r = computeImpact(
      input({
        courses: { active: 6, completed: 4, withdrawn: 9 },
        certificates: { valid: 3, competencies: ["Git basics", "git basics ", "Testing"] },
      }),
    );
    expect(figure(r, "learners_started").value).toBe(10); // withdrawn are not "started and staying"
    expect(figure(r, "completion_rate").value).toBe(40);
    expect(figure(r, "competencies_shown").value).toBe(2);
  });

  it("sums staff-entered savings and labels them as staff-entered; everything else is measured", () => {
    const r = computeImpact(
      input({
        entries: [
          { kind: "time_saved_hours", amount: 120 },
          { kind: "time_saved_hours", amount: 30.5 },
          { kind: "cost_saved_rwf", amount: 2_500_000 },
        ],
      }),
    );
    expect(figure(r, "time_saved").value).toBe(150.5);
    expect(figure(r, "cost_saved").value).toBe(2_500_000);
    const entered = r.sections.flatMap((s) => s.figures).filter((f) => f.basis === "staff_entered");
    expect(entered.map((f) => f.key)).toEqual(["time_saved", "cost_saved"]);
    expect(figure(r, "time_saved").note).toContain("Not verified");
  });

  it("every figure names its source; a cut-off record set is called a floor", () => {
    const r = computeImpact(input({ projects: [proj()], truncated: ["projects"] }));
    for (const f of r.sections.flatMap((s) => s.figures)) {
      expect(f.source.trim().length, f.key).toBeGreaterThan(5);
      expect(f.asOf).toBe(NOW.toISOString());
    }
    expect(figure(r, "systems_delivered").note).toContain("at least");
    expect(figure(r, "partners_working").note).toBeUndefined();
    expect(r.sections.map((s) => s.key)).toEqual([
      "clients",
      "systems",
      "learning",
      "interns",
      "savings",
      "partners",
      "quality",
    ]);
  });

  it("counts issues and partners and interns", () => {
    const r = computeImpact(
      input({
        projects: [proj({ issueNotes: 2 }), proj({ issueNotes: 1 }), proj()],
        partners: { prospect: 4, in_talks: 1, working: 3, paused: 0, ended: 2 },
        interns: { accepted: 5, completed: 3, withOutcomes: 2, projectLinks: 4 },
      }),
    );
    expect(figure(r, "issues_logged").value).toBe(3);
    expect(figure(r, "projects_with_issues").value).toBe(2);
    expect(figure(r, "partners_working").value).toBe(3);
    expect(figure(r, "interns_project_links").value).toBe(4);
    expect(reportRows(r).length).toBe(r.sections.flatMap((s) => s.figures).length);
  });
});

describe("M2: impact dashboard API", () => {
  async function setup() {
    const t = harness();
    const admin = await t.staff("admin@example.rw", ["admin"]);
    const support = await t.staff("support@example.rw", ["support"]);
    const editor = await t.staff("editor@example.rw", ["editor"]);
    return { t, admin, support, editor };
  }
  const entry = {
    kind: "time_saved_hours",
    amount: 40,
    description: "Clinic front desk no longer re-types records.",
    basis: "2 clerks x 20 hours a month, measured with the clinic manager.",
  };

  it("is admin-only: other staff and the public are refused", async () => {
    const s = await setup();
    for (const who of [s.support, s.editor]) {
      expect((await who.get("/impact")).status).toBe(403);
      expect((await who.get("/impact/export.csv")).status).toBe(403);
      expect((await who.post("/impact/entries", entry)).status).toBe(403);
    }
    expect((await s.t.api.get("/api/v1/admin/impact")).status).toBe(401);
  });

  it("returns a full report even with no data, using nulls and not invented zeros", async () => {
    const s = await setup();
    const res = await s.admin.get("/impact");
    expect(res.status).toBe(200);
    const sections = res.body.report.sections as {
      key: string;
      figures: { key: string; value: number | null }[];
    }[];
    const flat = sections.flatMap((x) => x.figures);
    expect(flat.length).toBeGreaterThanOrEqual(20);
    expect(flat.find((f) => f.key === "satisfaction_avg")?.value).toBeNull();
  });

  it("staff-entered figures need a description and a basis, are audited, and flow into the report and export", async () => {
    const s = await setup();
    expect((await s.admin.post("/impact/entries", { ...entry, basis: "" })).status).toBe(400);
    expect((await s.admin.post("/impact/entries", { ...entry, amount: -5 })).status).toBe(400);
    expect(
      (await s.admin.post("/impact/entries", { ...entry, projectId: "no-such-project" })).status,
    ).toBe(400);
    const created = await s.admin.post("/impact/entries", entry);
    expect(created.status).toBe(201);
    expect(created.body.entry.recordedBy).toBe(s.admin.id);
    const rep = await s.admin.get("/impact");
    const secs = rep.body.report.sections as {
      key: string;
      figures: { value: number; basis: string }[];
    }[];
    const time = secs.find((x) => x.key === "savings")?.figures[0];
    expect(time?.value).toBe(40);
    expect(time?.basis).toBe("staff_entered");
    const csv = await s.admin.get("/impact/export.csv");
    expect(csv.status).toBe(200);
    expect(csv.headers["content-type"]).toContain("text/csv");
    expect(csv.text).toContain("staff_entered");
    expect(csv.text.split("\r\n")[0]).toBe("Measure,Figure,Value,Unit,Basis,Source,Note,As of");
    const actions = s.t.audit.events.map((e) => e.action);
    expect(actions).toContain("admin.impact.entry");
    expect(actions).toContain("admin.impact.export");
    const del = await s.admin.del(`/impact/entries/${created.body.entry.id}`);
    expect(del.status).toBe(204);
    expect((await s.admin.del(`/impact/entries/${created.body.entry.id}`)).status).toBe(404);
  });

  it("export rows go through the formula-safe CSV writer", () => {
    const rows = reportRows(computeImpact(input({ entries: [] })));
    rows[0] = ["=1+1", "+1", null, "count", "measured", "-2", "@x", "now"];
    const line = toCsv(["a", "b", "c", "d", "e", "f", "g", "h"], rows).split("\r\n")[1] ?? "";
    expect(line.startsWith("'=")).toBe(true);
    expect(line).toContain(",'+1,");
    expect(line).not.toMatch(/(^|,)[=+\-@]/);
  });
});
