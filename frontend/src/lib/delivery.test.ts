import { describe, expect, it } from "vitest";
import {
  BUDGET_BAND_LABEL,
  DOCUMENT_MAX_BYTES,
  STAGES,
  STAGE_LABEL,
  TIMELINE_LABEL,
  documentProblem,
  formatRwf,
  formatSize,
  fromLines,
  mimeFor,
  parseAmount,
  parseInviteLines,
  toLines,
} from "./delivery";
import { BUDGET_BANDS, TIMELINES } from "./leads";

describe("parseAmount", () => {
  it("reads whole numbers, ignoring spaces and thousands commas", () => {
    expect(parseAmount("1500000")).toBe(1_500_000);
    expect(parseAmount(" 1,500,000 ")).toBe(1_500_000);
    expect(parseAmount("0")).toBe(0);
  });
  it("treats empty as not set, and anything else as invalid", () => {
    expect(parseAmount("")).toBeUndefined();
    expect(parseAmount("   ")).toBeUndefined();
    for (const bad of ["12.5", "-3", "1e6", "abc", "12 abc", "123456789012"])
      expect(parseAmount(bad), bad).toBe("invalid");
  });
});

describe("lines", () => {
  it("keeps one trimmed entry per non-empty line, and round-trips", () => {
    expect(toLines("  A site \n\n Booking\n   \nSMS")).toEqual(["A site", "Booking", "SMS"]);
    expect(toLines(fromLines(["a", "b"]))).toEqual(["a", "b"]);
  });
});

describe("documents", () => {
  it("accepts PDF and Word, by extension, case-insensitively", () => {
    expect(mimeFor("Agreement.PDF")).toBe("application/pdf");
    expect(mimeFor("a.docx")).toMatch(/wordprocessingml/);
    for (const bad of ["a.exe", "a.doc", "a.pdf.exe", "noext", "a.html"])
      expect(mimeFor(bad), bad).toBeNull();
  });
  it("explains a problem before upload, matching the server's limits", () => {
    expect(documentProblem({ name: "a.pdf", size: 1000 })).toBeNull();
    expect(documentProblem({ name: "a.exe", size: 1000 })).toMatch(/PDF/);
    expect(documentProblem({ name: "a.pdf", size: 0 })).toMatch(/empty/);
    expect(documentProblem({ name: "a.pdf", size: DOCUMENT_MAX_BYTES + 1 })).toMatch(/5 MB/);
    expect(documentProblem({ name: "a.pdf", size: DOCUMENT_MAX_BYTES })).toBeNull();
  });
});

describe("formatting", () => {
  it("shows RWF with separators, and a dash when there is no figure", () => {
    expect(formatRwf(1_500_000)).toBe("1,500,000 RWF");
    expect(formatRwf(undefined)).toBe("-");
    expect(formatRwf(0)).toBe("0 RWF");
  });
  it("shows sizes in KB or MB", () => {
    expect(formatSize(10)).toBe("1 KB");
    expect(formatSize(2048)).toBe("2 KB");
    expect(formatSize(1.5 * 1024 * 1024)).toBe("1.5 MB");
  });
});

describe("labels", () => {
  it("has a label for every stage, budget band and timeline the form can send", () => {
    for (const s of STAGES) expect(STAGE_LABEL[s], s).toBeTruthy();
    for (const [code] of BUDGET_BANDS) expect(BUDGET_BAND_LABEL[code], code).toBeTruthy();
    for (const [code] of TIMELINES) expect(TIMELINE_LABEL[code], code).toBeTruthy();
  });
  it("uses the same wording as the public form", () => {
    for (const [code, label] of BUDGET_BANDS) expect(BUDGET_BAND_LABEL[code]).toBe(label);
    for (const [code, label] of TIMELINES) expect(TIMELINE_LABEL[code]).toBe(label);
  });
  it("lists the stages in the order of the pipeline, ending at closed", () => {
    expect(STAGES.join(",")).toBe(
      "intake,assessment,design,agreement,build,handover,support,closed",
    );
  });
});

describe("parseInviteLines", () => {
  it("reads an email, or an email with a name, one person per line", () => {
    const { entries, bad } = parseInviteLines(
      "ange@school.rw, Ange Uwase\n JEAN@school.rw \n\nmarie@school.rw;Marie",
    );
    expect(bad).toEqual([]);
    expect(entries).toEqual([
      { email: "ange@school.rw", name: "Ange Uwase" },
      { email: "jean@school.rw" },
      { email: "marie@school.rw", name: "Marie" },
    ]);
  });
  it("reports lines that are not email addresses instead of dropping them silently", () => {
    const { entries, bad } = parseInviteLines("ok@school.rw\nnot an email\nname only\n@x.rw");
    expect(entries).toHaveLength(1);
    expect(bad).toEqual(["not an email", "name only", "@x.rw"]);
  });
  it("caps a name at the server's limit", () => {
    const { entries } = parseInviteLines(`a@b.rw, ${"x".repeat(300)}`);
    expect(entries[0]?.name?.length).toBe(120);
  });
});
