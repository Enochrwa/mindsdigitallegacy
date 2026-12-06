#!/usr/bin/env node
// The launch gate, as far as a computer can read it (Sprint 7, P9; the list is section 5 of docs/05-sprint-plan.md).
//
//   node scripts/launch-check.mjs [--json] [--strict]
//
// AUTOMATIC items read evidence that lives in this repository (an accepted decision record, a recorded legal
// approval, a filled-in results table, a signed go/no-go record). They can fail the gate. MANUAL items are
// things only a person can confirm (a company registration, a signed agreement); they are listed with an owner
// and never pass by themselves. Exit code: 1 if any automatic item fails, or with --strict if anything is not
// yet confirmed. A pass here is necessary for launch, never sufficient: the go/no-go meeting decides.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** @typedef {{ id: string; label: string; kind: "auto" | "manual"; ok: boolean | null; detail: string; owner?: string }} Item */

/** Table cells of the row that starts with `name`, or null. */
function tableRow(text, name) {
  const line = text.split("\n").find((l) => l.trim().toLowerCase().startsWith(`| ${name.toLowerCase()} |`));
  return line ? line.split("|").slice(1, -1).map((c) => c.trim()) : null;
}

/** The `{ ... }` body of `key:` in lib/legal.ts, flat objects only. */
function legalEntry(text, key) {
  const m = new RegExp(`${key}:\\s*\\{([^}]*)\\}`).exec(text);
  if (!m) return null;
  const body = m[1];
  const field = (name) => new RegExp(`${name}:\\s*"([^"]*)"`).exec(body)?.[1];
  return { status: field("status"), reviewedBy: field("reviewedBy"), reviewedOn: field("reviewedOn") };
}

/**
 * @param {(path: string) => string | null} read  returns a file's text relative to the repository, or null
 * @returns {Item[]}
 */
export function evaluateGate(read) {
  /** @type {Item[]} */
  const items = [];
  const auto = (id, label, ok, detail) => items.push({ id, label, kind: "auto", ok, detail });
  const manual = (id, label, owner, detail) => items.push({ id, label, kind: "manual", ok: null, detail, owner });

  // --- evidence in the repository ---------------------------------------------------------------------------
  const adr = read("docs/adr/0003-data-residency-and-hosting.md") ?? "";
  const adrStatus = /^- Status:\s*(.+)$/m.exec(adr)?.[1] ?? "";
  auto("adr3", "ADR-0003 (where personal data lives) is Accepted", /accepted/i.test(adrStatus) && !/proposed/i.test(adrStatus), adrStatus ? `status line: ${adrStatus.replace(/\*/g, "")}` : "decision record not found");

  const legal = read("frontend/src/lib/legal.ts") ?? "";
  for (const [key, label] of [["privacy", "Privacy notice"], ["terms", "Terms of Service"]]) {
    const e = legalEntry(legal, key);
    const ok = e?.status === "approved" && Boolean(e.reviewedBy) && /^\d{4}-\d{2}-\d{2}$/.test(e.reviewedOn ?? "");
    auto(`legal_${key}`, `${label} approved by a Rwandan lawyer, with name and date recorded`, ok, ok ? `${e.reviewedBy}, ${e.reviewedOn}` : "still a draft in frontend/src/lib/legal.ts");
  }
  const ncsa = /ncsaRegistered:\s*true/.test(legal);
  const dpo = /dpoNamed:\s*true/.test(legal);
  auto("ncsa", "NCSA registration done and a data protection officer named (recorded in legal.ts)", ncsa && dpo, `registered: ${ncsa ? "yes" : "no"}; officer named: ${dpo ? "yes" : "no"}`);

  const deploy = read(".github/workflows/deploy.yml") ?? "";
  const rollback = read(".github/workflows/rollback.yml");
  auto("release_pipeline", "Releases go through a production environment, and a rollback workflow exists", /environment:\s*\n\s*name:\s*production/.test(deploy) && rollback !== null && /name:\s*production/.test(rollback), deploy === "" ? "deploy.yml missing" : "deploy.yml and rollback.yml use the production environment (the approval rule itself is a GitHub setting: check it)");

  const review = read("docs/15-security-review.md") ?? "";
  auto("security_review", "Structured security review: no Critical or High finding open", /No Critical or High finding is open/.test(review), /No Critical or High finding is open/.test(review) ? "stated in docs/15" : "docs/15 does not say so");

  const deployDoc = read("docs/12-deployment.md") ?? "";
  const rows = ["Gmail", "Outlook", "Rwandan provider"].map((n) => [n, tableRow(deployDoc, n)]);
  const missing = rows.filter(([, cells]) => !cells || cells.slice(1).some((c) => c === "")).map(([n]) => n);
  auto("email_delivery", "Real email delivery verified (Gmail, Outlook, one Rwandan provider) and written in doc 12", missing.length === 0, missing.length === 0 ? "all three rows filled" : `not filled in: ${missing.join(", ")}`);

  const record = read("docs/21-go-no-go.md") ?? "";
  const decided = /^- Decision:\s*\**GO\**\s*$/im.test(record);
  const signed = record !== "" && !/_{3,}/.test(record.split("## Sign-off")[1] ?? "___");
  auto("go_no_go", "The go/no-go record (doc 21) says GO and both founders have signed", decided && signed, record === "" ? "record not found" : decided ? (signed ? "GO, signed" : "GO but not signed") : "decision not recorded");

  // --- things only a person can confirm ---------------------------------------------------------------------
  manual("rdb", "Company registered with RDB; domain and handles secured", "Founder A", "F2, F7");
  manual("intern_terms", "Internship Guidelines (2020) read; intern terms drafted and lawyer-reviewed", "Founder B", "F6, F5");
  manual("founders_agreement", "Founders' agreement signed", "Both", "F8");
  manual("two_factor", "Two-step sign-in on every critical account; recovery access shared", "Founder A", "F7");
  manual("restore_real", "Backups configured, and one restore tested from a real backup (the 2026-12-04 drill used synthetic data)", "Founder A", "doc 17");
  manual("csp_clean", "CSP enforced with a clean production run and reports collected", "Founder A", "doc 12");
  manual("videos", "Unlisted-video embeds verified on the production domain (npm run videos:check)", "Founder B", "C9");
  manual("support_target", "Support reply target on the Help page confirmed by the founders", "Founder B", "doc 20");
  manual("contact_details", "Official contact details (email, telephone, address, hours) published from the one constant in frontend/src/lib/company.ts", "Founder A", "G4, F12");
  manual("legal_name", "Registered legal name and number published in the footer and legal pages (COMPANY in frontend/src/lib/legal.ts); only verified team shown", "Founder A", "G5, F2, F13");
  manual("offer_status", "Every service, sector and course shows its true status (Open now, Pilot or Coming soon) in frontend/src/lib/content.ts", "Founder B", "G3, F11");
  manual("pilot_week", "One clean pilot week: no Sev-1 or Sev-2 incident, funnel and email delivery healthy", "Both", "doc 19");
  return items;
}

const here = dirname(fileURLToPath(import.meta.url));
const readFromDisk = (p) => {
  try {
    return readFileSync(resolve(here, "..", p), "utf8");
  } catch {
    return null;
  }
};

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = new Set(process.argv.slice(2));
  const items = evaluateGate(readFromDisk);
  if (args.has("--json")) console.log(JSON.stringify(items, null, 2));
  else {
    const mark = (i) => (i.kind === "manual" ? "????" : i.ok ? "PASS" : "FAIL");
    for (const i of items) console.log(`${mark(i)}  ${i.label}\n      ${i.kind === "manual" ? `needs a person (${i.owner}, ${i.detail})` : i.detail}`);
    const failed = items.filter((i) => i.kind === "auto" && !i.ok).length;
    const open = items.filter((i) => i.kind === "manual").length;
    console.log(`\n${items.filter((i) => i.kind === "auto" && i.ok).length} automatic checks pass, ${failed} fail, ${open} need a person to confirm.`);
    console.log(failed === 0 && open === 0 ? "The gate is clear." : "The gate is NOT clear. That is expected until the founders' tasks are done.");
  }
  const failed = items.some((i) => i.kind === "auto" && !i.ok);
  process.exit(failed || (args.has("--strict") && items.some((i) => i.kind === "manual")) ? 1 : 0);
}
