import { describe, expect, it } from "vitest";
import { DEPARTMENTS } from "./internships";
import { POSTING_TEMPLATES, dayFromNow } from "./internship-templates";

describe("posting templates", () => {
  it("exist for every department and fit the server's limits", () => {
    for (const d of DEPARTMENTS) {
      const t = POSTING_TEMPLATES[d];
      expect(t, d).toBeDefined();
      expect(t.title.length).toBeLessThanOrEqual(100);
      expect(t.summary.length).toBeGreaterThanOrEqual(20);
      expect(t.summary.length).toBeLessThanOrEqual(300);
      expect(t.description.length).toBeGreaterThanOrEqual(50);
      expect(t.requirements.length).toBeGreaterThanOrEqual(1);
      expect(t.requirements.length).toBeLessThanOrEqual(12);
      expect(t.learningGoals.length).toBeGreaterThanOrEqual(1);
      expect(t.learningGoals.length).toBeLessThanOrEqual(10);
      expect(t.responsibilities.length).toBeLessThanOrEqual(10);
      expect(t.whoCanApply.length).toBeLessThanOrEqual(8);
      expect(t.perks.length).toBeLessThanOrEqual(8);
      expect(t.skills.length).toBeLessThanOrEqual(10);
      for (const line of [
        ...t.requirements,
        ...t.learningGoals,
        ...t.responsibilities,
        ...t.whoCanApply,
      ])
        expect(line.length).toBeLessThanOrEqual(200);
      for (const p of t.perks) expect(p.length).toBeLessThanOrEqual(100);
      for (const s of t.skills) expect(s.length).toBeLessThanOrEqual(40);
    }
  });
});

describe("dates", () => {
  it("adds days in local time, across month ends", () => {
    expect(dayFromNow(14, new Date(2026, 11, 20))).toBe("2027-01-03");
    expect(dayFromNow(0, new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});
