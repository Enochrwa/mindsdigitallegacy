import { describe, expect, it } from "vitest";
import { publicView, publishProblems, slugFor } from "./casestudies.rules.js";
import type { CaseStudy } from "./casestudies.types.js";

const base = (over: Partial<CaseStudy> = {}): CaseStudy => ({
  id: "cs1",
  slug: "clinic-booking",
  title: "Clinic booking",
  sector: "Health",
  summary: "Patients book visits from their phones.",
  challenge: "Paper registers",
  approach: "A small web app",
  result: "Waiting time halved",
  evidenceUrl: "https://example.rw/clinic",
  clientName: "Kigali Clinics Ltd",
  projectId: "p1",
  consent: {
    givenBy: "Grace Mukamana",
    givenOn: "2026-11-30",
    method: "email",
    reference: "mail 30 Nov",
    allowsClientName: true,
    recordedBy: "staff1",
    recordedAt: new Date("2026-12-01T00:00:00Z"),
  },
  status: "published",
  publishedAt: new Date("2026-12-02T00:00:00Z"),
  version: 3,
  createdBy: "staff1",
  createdAt: new Date("2026-11-30T00:00:00Z"),
  updatedAt: new Date("2026-12-02T00:00:00Z"),
  ...over,
});

describe("publishProblems", () => {
  it("is empty for a complete case study with consent", () => {
    expect(publishProblems(base({ status: "draft" }))).toEqual([]);
  });
  it("names every missing piece", () => {
    const p = publishProblems(
      base({ consent: undefined, result: undefined, evidenceUrl: undefined, summary: " " }),
    );
    expect(p).toHaveLength(4);
  });
  it("refuses withdrawn consent", () => {
    const p = publishProblems(base({ consent: { ...base().consent!, withdrawnAt: new Date() } }));
    expect(p.join(" ")).toContain("withdrew");
  });
});

describe("publicView", () => {
  it("exposes exactly the allow-listed fields and nothing internal", () => {
    const view = publicView(base());
    expect(Object.keys(view ?? {}).sort()).toEqual(
      [
        "approach",
        "challenge",
        "clientName",
        "evidenceUrl",
        "publishedAt",
        "result",
        "sector",
        "slug",
        "summary",
        "title",
      ].sort(),
    );
    const text = JSON.stringify(view);
    for (const secret of ["Grace Mukamana", "staff1", "p1", "mail 30 Nov", "consent", "version"])
      expect(text).not.toContain(secret);
  });
  it("hides the client's name unless consent allows it", () => {
    const anon = publicView(base({ consent: { ...base().consent!, allowsClientName: false } }));
    expect(anon).not.toHaveProperty("clientName");
    expect(JSON.stringify(anon)).not.toContain("Kigali Clinics");
  });
  it("shows nothing for a draft, a withdrawn consent, or a missing proof", () => {
    expect(publicView(base({ status: "draft" }))).toBeNull();
    expect(
      publicView(base({ consent: { ...base().consent!, withdrawnAt: new Date() } })),
    ).toBeNull();
    expect(publicView(base({ consent: undefined }))).toBeNull();
    expect(publicView(base({ evidenceUrl: undefined }))).toBeNull();
    expect(publicView(base({ result: undefined }))).toBeNull();
    expect(publicView(base({ publishedAt: undefined }))).toBeNull();
  });
});

describe("slugFor", () => {
  it("makes a clean slug and numbers repeats", () => {
    expect(slugFor("Kigali Clinics: Booking, v2!", 0)).toBe("kigali-clinics-booking-v2");
    expect(slugFor("Kigali Clinics: Booking, v2!", 1)).toBe("kigali-clinics-booking-v2-2");
    expect(slugFor("Café  naïve", 0)).toBe("cafe-naive");
    expect(slugFor("!!!", 0)).toBe("case-study");
    expect(slugFor("a".repeat(200), 0).length).toBeLessThanOrEqual(60);
  });
});
