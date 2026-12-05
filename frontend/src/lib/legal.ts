/**
 * The legal state of the public notices, in one place (Sprint 7, P4).
 *
 * A lawyer's review cannot be written by the team that wrote the text, so the pages stay marked as drafts until
 * a real approval is recorded here. Recording one means filling in who approved it and when; the test below
 * refuses an "approved" entry without both, and `npm run launch:check` at the repository root reports every
 * entry that is still a draft. Nothing else on the site decides whether the draft notice is shown.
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
