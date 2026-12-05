import { describe, expect, it } from "vitest";
import { LEGAL, isApproved, legalProblems, legalSubtitle } from "./legal";

describe("legal status", () => {
  it("the recorded state is internally consistent", () => {
    expect(legalProblems(LEGAL)).toEqual([]);
  });

  it("refuses an approval without a name and a date", () => {
    expect(legalProblems({ terms: { status: "approved" } })).toHaveLength(2);
    expect(
      legalProblems({ terms: { status: "approved", reviewedBy: "Firm", reviewedOn: "20 Nov" } }),
    ).toEqual(["terms: approved without a date (YYYY-MM-DD)."]);
    expect(
      legalProblems({
        terms: { status: "approved", reviewedBy: "Firm", reviewedOn: "2027-01-15" },
      }),
    ).toEqual([]);
  });

  it("only says reviewed when it is", () => {
    expect(legalSubtitle("2026-12", { status: "draft" })).toBe(
      "Version 2026-12. Draft pending legal review.",
    );
    expect(legalSubtitle("2026-12", { status: "approved" })).toContain("Draft pending");
    const done = { status: "approved", reviewedBy: "A. Firm", reviewedOn: "2027-01-15" } as const;
    expect(legalSubtitle("2026-12", done)).toBe(
      "Version 2026-12. Reviewed by A. Firm on 2027-01-15.",
    );
    expect(isApproved(done)).toBe(true);
  });
});
