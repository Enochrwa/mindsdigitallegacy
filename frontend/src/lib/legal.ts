/**
 * The legal state of the public notices, in one place (Sprint 7, P4).
 *
 * A lawyer's review cannot be written by the team that wrote the text, so the pages stay marked as drafts until
 * a real approval is recorded here. Recording one means filling in who approved it and when; the test below
 * refuses an "approved" entry without both, and `node scripts/launch-check.mjs` (there is no root package.json)
 * reports every entry that is still a draft. Nothing else on the site decides whether the draft notice is shown.
 */
export type LegalStatus = "draft" | "approved";

export interface LegalEntry {
  status: LegalStatus;
  /** Who approved it (a person or firm). Required once approved. */
  reviewedBy?: string;
  /** Date of approval, YYYY-MM-DD. Required once approved. */
  reviewedOn?: string;
}

export const LEGAL: Record<"privacy" | "terms", LegalEntry> = {
  privacy: { status: "draft" },
  terms: { status: "draft" },
};

/** Registration with the National Cyber Security Authority and the named data protection officer. */
export const COMPLIANCE: { ncsaRegistered: boolean; dpoNamed: boolean } = {
  ncsaRegistered: false,
  dpoNamed: false,
};

/**
 * The registered company (Sprint 7, G5). Left empty until the RDB registration exists (F2); the site shows the
 * trading name and never an invented legal name or number.
 */
export const COMPANY: { legalName?: string; registrationNumber?: string } = {};

export const TRADING_NAME = "Minds Digital Legacy (MDL)";

/** The name to show: the registered legal name once there is one, otherwise the trading name. */
export function companyName(company: { legalName?: string } = COMPANY): string {
  return company.legalName?.trim() || TRADING_NAME;
}

/** "Registration no. X", or null while there is no number. */
export function registrationLine(
  company: { registrationNumber?: string } = COMPANY,
): string | null {
  const n = company.registrationNumber?.trim();
  return n ? `Registration no. ${n}` : null;
}

export const isApproved = (entry: LegalEntry): boolean => entry.status === "approved";

/** The line under the page title. */
export function legalSubtitle(version: string, entry: LegalEntry): string {
  if (isApproved(entry) && entry.reviewedBy && entry.reviewedOn)
    return `Version ${version}. Reviewed by ${entry.reviewedBy} on ${entry.reviewedOn}.`;
  return `Version ${version}. Draft pending legal review.`;
}

/** Problems with the record itself: an approval nobody signed is worse than a draft. */
export function legalProblems(entries: Record<string, LegalEntry> = LEGAL): string[] {
  const problems: string[] = [];
  for (const [name, e] of Object.entries(entries)) {
    if (e.status !== "approved") continue;
    if (!e.reviewedBy?.trim()) problems.push(`${name}: approved without saying who approved it.`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.reviewedOn ?? ""))
      problems.push(`${name}: approved without a date (YYYY-MM-DD).`);
  }
  return problems;
}
