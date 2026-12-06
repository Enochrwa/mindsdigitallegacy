import { describe, expect, it } from "vitest";
import { evaluateGate } from "../../../scripts/launch-check.mjs";

const LEGAL_DONE = `
  privacy: { status: "approved", reviewedBy: "A. Firm", reviewedOn: "2027-01-15" },
  terms: { status: "approved", reviewedBy: "A. Firm", reviewedOn: "2027-01-15" },
  ncsaRegistered: true, dpoNamed: true,`;
const MAIL_DONE = `| Mailbox | a | b | c |
| Gmail | inbox | inbox | 2027-01-10 |
| Outlook | inbox | inbox | 2027-01-10 |
| Rwandan provider | inbox | inbox | 2027-01-11 |`;
const RECORD_DONE = `- Decision: **GO**\n\n## Sign-off\n- Founder A: Aline U., 2027-01-20\n- Founder B: Jean H., 2027-01-20\n`;

const everythingDone: Record<string, string> = {
  "docs/adr/0003-data-residency-and-hosting.md": "# ADR\n\n- Status: **Accepted**\n",
  "frontend/src/lib/legal.ts": LEGAL_DONE,
  ".github/workflows/deploy.yml":
    "jobs:\n  production:\n    environment:\n      name: production\n",
  ".github/workflows/rollback.yml": "    environment:\n      name: production\n",
  "docs/15-security-review.md": "No Critical or High finding is open from this review.",
  "docs/12-deployment.md": MAIL_DONE,
  "docs/21-go-no-go.md": RECORD_DONE,
};
const gate = (files: Record<string, string>) => evaluateGate((p) => files[p] ?? null);
const auto = (files: Record<string, string>) => gate(files).filter((i) => i.kind === "auto");
const failing = (files: Record<string, string>) =>
  auto(files)
    .filter((i) => !i.ok)
    .map((i) => i.id);

describe("launch gate", () => {
  it("passes every automatic item when the evidence is all there", () => {
    expect(failing(everythingDone)).toEqual([]);
  });

  it("never lets a manual item pass by itself", () => {
    const manual = gate(everythingDone).filter((i) => i.kind === "manual");
    expect(manual.length).toBeGreaterThan(5);
    expect(manual.map((i) => i.id)).toEqual(
      expect.arrayContaining(["contact_details", "legal_name", "offer_status"]),
    );
    expect(manual.every((i) => i.ok === null && i.owner)).toBe(true);
  });

  it("lists the three honesty items from Sprint 7 G4, G5 and G3 as manual, with owners", () => {
    const items = gate(everythingDone).filter((i) =>
      ["contact_details", "legal_name", "offer_status"].includes(i.id),
    );
    expect(items).toHaveLength(3);
    expect(items.every((i) => i.kind === "manual" && i.ok === null && i.owner)).toBe(true);
  });

  it("fails on an empty repository rather than passing on missing files", () => {
    expect(failing({})).toEqual([
      "adr3",
      "legal_privacy",
      "legal_terms",
      "ncsa",
      "release_pipeline",
      "security_review",
      "email_delivery",
      "go_no_go",
    ]);
  });

  it("does not accept a Proposed decision, or an approval nobody signed or dated", () => {
    expect(
      failing({
        ...everythingDone,
        "docs/adr/0003-data-residency-and-hosting.md":
          "- Status: **Proposed. Needs legal confirmation.**",
      }),
    ).toEqual(["adr3"]);
    expect(
      failing({
        ...everythingDone,
        "frontend/src/lib/legal.ts": LEGAL_DONE.replace(', reviewedOn: "2027-01-15"', "").replace(
          'privacy: { status: "approved", reviewedBy: "A. Firm" }',
          "x",
        ),
      }),
    ).toContain("legal_privacy");
    expect(
      failing({
        ...everythingDone,
        "frontend/src/lib/legal.ts": LEGAL_DONE.replace(
          'reviewedBy: "A. Firm", reviewedOn: "2027-01-15" },\n  terms',
          'reviewedBy: "", reviewedOn: "2027-01-15" },\n  terms',
        ),
      }),
    ).toContain("legal_privacy");
  });

  it("needs every mailbox row filled in, not just some", () => {
    const half = MAIL_DONE.replace(
      "| Rwandan provider | inbox | inbox | 2027-01-11 |",
      "| Rwandan provider | | | |",
    );
    const item = auto({ ...everythingDone, "docs/12-deployment.md": half }).find(
      (i) => i.id === "email_delivery",
    );
    expect(item?.ok).toBe(false);
    expect(item?.detail).toContain("Rwandan provider");
  });

  it("needs the decision to be GO and the sign-off lines to be filled", () => {
    expect(
      failing({
        ...everythingDone,
        "docs/21-go-no-go.md": RECORD_DONE.replace("**GO**", "**PENDING**"),
      }),
    ).toEqual(["go_no_go"]);
    expect(
      failing({
        ...everythingDone,
        "docs/21-go-no-go.md": RECORD_DONE.replace("Jean H., 2027-01-20", "______"),
      }),
    ).toEqual(["go_no_go"]);
    expect(
      failing({
        ...everythingDone,
        "docs/21-go-no-go.md": RECORD_DONE.replace("**GO**", "**NO-GO**"),
      }),
    ).toEqual(["go_no_go"]);
  });

  it("notices a production release that no longer needs approval", () => {
    expect(
      failing({
        ...everythingDone,
        ".github/workflows/deploy.yml": "jobs:\n  production:\n    runs-on: x\n",
      }),
    ).toEqual(["release_pipeline"]);
    expect(failing({ ...everythingDone, ".github/workflows/rollback.yml": "" })).toContain(
      "release_pipeline",
    );
  });
});
