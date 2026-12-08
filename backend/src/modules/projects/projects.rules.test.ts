import { describe, expect, it } from "vitest";
import {
  agreementState,
  canMoveDocument,
  expectedProfitRwf,
  milestoneProblem,
  milestoneTotals,
  nextStages,
  reviewReminderCutoff,
  safeFileName,
  sniffDocument,
  stageProblem,
} from "./projects.rules.js";
import { STAGES } from "./projects.types.js";
import type { Milestone, Stage } from "./projects.types.js";

const ready = (stage: Stage, status: "active" | "on_hold" | "cancelled" = "active") => ({
  stage,
  status,
  scope: { included: ["Booking system"], excluded: [] },
  pricing: { quotedPriceRwf: 1_000_000 },
});
const signed = { hasSignedAgreement: true };
const unsigned = { hasSignedAgreement: false };

describe("stage transitions", () => {
  it("allows exactly the one-step moves forward, and the rework steps back before the agreement", () => {
    const allowed: [Stage, Stage][] = [
      ["intake", "assessment"],
      ["assessment", "design"],
      ["design", "agreement"],
      ["agreement", "build"],
      ["build", "handover"],
      ["handover", "support"],
      ["assessment", "intake"],
      ["design", "assessment"],
      ["agreement", "design"],
    ];
    for (const from of STAGES) {
      for (const to of STAGES) {
        if (to === "closed" || from === "closed" || from === to) continue;
        const problem = stageProblem(ready(from), to, undefined, signed);
        const expected = allowed.some(([a, b]) => a === from && b === to);
        expect(problem === null, `${from} -> ${to}`).toBe(expected);
      }
    }
  });

  it("refuses to skip a step", () => {
    expect(stageProblem(ready("intake"), "build", undefined, signed)).toBe("NOT_ALLOWED");
    expect(stageProblem(ready("design"), "handover", undefined, signed)).toBe("NOT_ALLOWED");
  });

  it("refuses to step back once building has started", () => {
    expect(stageProblem(ready("build"), "agreement", undefined, signed)).toBe("NOT_ALLOWED");
    expect(stageProblem(ready("handover"), "build", undefined, signed)).toBe("NOT_ALLOWED");
  });

  it("will not start the build without a signed agreement", () => {
    expect(stageProblem(ready("agreement"), "build", undefined, unsigned)).toBe(
      "AGREEMENT_NOT_SIGNED",
    );
    expect(stageProblem(ready("agreement"), "build", undefined, signed)).toBeNull();
  });

  it("needs a scope and a price before the agreement stage, but not when stepping back to it", () => {
    const noScope = { ...ready("design"), scope: { included: [], excluded: [] } };
    expect(stageProblem(noScope, "agreement", undefined, unsigned)).toBe("SCOPE_REQUIRED");
    const noPrice = { ...ready("design"), pricing: {} };
    expect(stageProblem(noPrice, "agreement", undefined, unsigned)).toBe("PRICE_REQUIRED");
    expect(stageProblem(ready("design"), "agreement", undefined, unsigned)).toBeNull();
  });

  it("does not move a project that is on hold or cancelled", () => {
    expect(stageProblem(ready("intake", "on_hold"), "assessment", undefined, signed)).toBe(
      "NOT_ACTIVE",
    );
    expect(stageProblem(ready("intake", "cancelled"), "assessment", undefined, signed)).toBe(
      "NOT_ACTIVE",
    );
  });

  it("can always be closed, with a reason, even when on hold", () => {
    expect(stageProblem(ready("intake", "on_hold"), "closed", "declined", unsigned)).toBeNull();
    expect(stageProblem(ready("build"), "closed", undefined, unsigned)).toBe(
      "CLOSE_REASON_REQUIRED",
    );
  });

  it("only lets a project that reached handover close as completed", () => {
    expect(stageProblem(ready("build"), "closed", "completed", signed)).toBe("COMPLETED_TOO_EARLY");
    expect(stageProblem(ready("handover"), "closed", "completed", signed)).toBeNull();
    expect(stageProblem(ready("support"), "closed", "completed", signed)).toBeNull();
  });

  it("treats closed as final and refuses a move to the same stage", () => {
    expect(stageProblem(ready("closed"), "support", undefined, signed)).toBe("PROJECT_CLOSED");
    expect(stageProblem(ready("closed"), "closed", "cancelled", signed)).toBe("PROJECT_CLOSED");
    expect(stageProblem(ready("design"), "design", undefined, signed)).toBe("SAME_STAGE");
  });

  it("offers the screen the right buttons", () => {
    expect(nextStages(ready("design"))).toEqual(["assessment", "agreement", "closed"]);
    expect(nextStages(ready("intake"))).toEqual(["assessment", "closed"]);
    expect(nextStages(ready("build"))).toEqual(["handover", "closed"]);
    expect(nextStages(ready("design", "on_hold"))).toEqual(["closed"]);
    expect(nextStages(ready("closed"))).toEqual([]);
  });
});

describe("money", () => {
  const m = (amountRwf: number, status: Milestone["status"] = "planned"): Milestone => ({
    id: String(amountRwf),
    title: "Part",
    amountRwf,
    status,
  });

  it("computes expected profit or loss, and says nothing when a figure is missing", () => {
    expect(
      expectedProfitRwf({ pricing: { quotedPriceRwf: 900 }, estimate: { internalCostRwf: 600 } }),
    ).toBe(300);
    expect(
      expectedProfitRwf({ pricing: { quotedPriceRwf: 500 }, estimate: { internalCostRwf: 650 } }),
    ).toBe(-150);
    expect(expectedProfitRwf({ pricing: {}, estimate: { internalCostRwf: 650 } })).toBeUndefined();
    expect(expectedProfitRwf({ pricing: { quotedPriceRwf: 500 }, estimate: {} })).toBeUndefined();
  });

  it("totals milestones and what is paid", () => {
    expect(milestoneTotals([m(100, "paid"), m(300), m(50, "invoiced")])).toEqual({
      total: 450,
      paid: 100,
      outstanding: 350,
    });
  });

  it("refuses milestones that exceed the quoted price", () => {
    expect(milestoneProblem([m(600), m(500)], 1000)).not.toBeNull();
    expect(milestoneProblem([m(600), m(400)], 1000)).toBeNull();
    expect(milestoneProblem([m(600), m(500)], undefined)).toBeNull();
  });
});

describe("documents", () => {
  it("moves draft to sent to signed, lets a sent one go back, and never changes a signed one", () => {
    expect(canMoveDocument("draft", "sent")).toBe(true);
    expect(canMoveDocument("sent", "signed")).toBe(true);
    expect(canMoveDocument("sent", "draft")).toBe(true);
    expect(canMoveDocument("draft", "signed")).toBe(false);
    expect(canMoveDocument("signed", "draft")).toBe(false);
    expect(canMoveDocument("signed", "sent")).toBe(false);
  });

  const pdfType = "application/pdf";
  const docxType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

  it("accepts a real PDF and DOCX by their first bytes", () => {
    expect(sniffDocument(Buffer.from("%PDF-1.7 rest"), pdfType)).toBe("pdf");
    expect(sniffDocument(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0]), docxType)).toBe("docx");
  });

  it("refuses a file whose bytes do not match what it claims to be", () => {
    expect(sniffDocument(Buffer.from("<html><script>alert(1)</script>"), pdfType)).toBeNull();
    expect(sniffDocument(Buffer.from("%PDF-1.7"), docxType)).toBeNull();
    expect(sniffDocument(Buffer.from([0x50, 0x4b, 0x03, 0x04]), pdfType)).toBeNull();
    expect(sniffDocument(Buffer.from("MZ\x90\x00"), "application/x-msdownload")).toBeNull();
    expect(sniffDocument(Buffer.alloc(0), pdfType)).toBeNull();
  });

  it("ignores a charset suffix on the declared type", () => {
    expect(sniffDocument(Buffer.from("%PDF-1.4"), "application/pdf; charset=binary")).toBe("pdf");
  });

  it("makes file names safe", () => {
    expect(safeFileName("../../etc/passwd", "pdf")).toBe("passwd.pdf");
    expect(safeFileName("C:\\Users\\me\\Proposal v2.docx", "docx")).toBe("Proposal v2.docx");
    expect(safeFileName('evil"\r\nname<script>.pdf', "pdf")).toBe("evilnamescript.pdf");
    expect(safeFileName("", "pdf")).toBe("document.pdf");
    expect(safeFileName("....pdf", "pdf")).toBe("document.pdf");
    expect(safeFileName("a".repeat(300) + ".pdf", "pdf").length).toBeLessThanOrEqual(84);
    expect(safeFileName("contract.exe", "pdf")).toBe("contract.pdf");
  });

  it("summarises agreement state for the list", () => {
    expect(agreementState([])).toBe("none");
    expect(agreementState([{ kind: "proposal", status: "signed" }])).toBe("none");
    expect(agreementState([{ kind: "agreement", status: "draft" }])).toBe("draft");
    expect(
      agreementState([
        { kind: "agreement", status: "draft" },
        { kind: "agreement", status: "sent" },
      ]),
    ).toBe("sent");
    expect(
      agreementState([
        { kind: "agreement", status: "signed" },
        { kind: "agreement", status: "draft" },
      ]),
    ).toBe("signed");
  });
});

describe("review reminder cutoff", () => {
  it("is N days before now", () => {
    const now = new Date("2026-12-15T10:00:00Z");
    expect(reviewReminderCutoff(now, 14).toISOString()).toBe("2026-12-01T10:00:00.000Z");
  });
});
