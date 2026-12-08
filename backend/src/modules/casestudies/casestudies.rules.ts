import type { CaseStudy } from "./casestudies.types.js";

/**
 * What must be true before a case study can be shown on the public site. Every item is something a visitor
 * would otherwise have to take on trust, or something the client has not agreed to.
 */
export function publishProblems(cs: CaseStudy): string[] {
  const out: string[] = [];
  if (cs.consent === undefined) out.push("Record the client's consent first.");
  else if (cs.consent.withdrawnAt !== undefined)
    out.push("The client withdrew consent, so this cannot be published.");
  if (!cs.summary.trim()) out.push("Write a short summary.");
  if (!cs.result?.trim()) out.push("Say what the result was.");
  if (cs.evidenceUrl === undefined) out.push("Add a link to evidence a visitor can check.");
  return out;
}

export interface PublicCaseStudy {
  slug: string;
  title: string;
  sector: string;
  summary: string;
  challenge?: string;
  approach?: string;
  result: string;
  evidenceUrl: string;
  clientName?: string;
  publishedAt: string;
}

/**
 * The only shape that leaves the building. An allow-list: consent details, the project link, the client's
 * contact data and staff ids are not copied, so a new internal field can never leak by being added to the
 * record. The client's name appears only when the consent says it may.
 */
export function publicView(cs: CaseStudy): PublicCaseStudy | null {
  if (
    cs.status !== "published" ||
    cs.publishedAt === undefined ||
    cs.consent === undefined ||
    cs.consent.withdrawnAt !== undefined ||
    cs.result === undefined ||
    cs.evidenceUrl === undefined
  )
    return null;
  return {
    slug: cs.slug,
    title: cs.title,
    sector: cs.sector,
    summary: cs.summary,
    ...(cs.challenge === undefined ? {} : { challenge: cs.challenge }),
    ...(cs.approach === undefined ? {} : { approach: cs.approach }),
    result: cs.result,
    evidenceUrl: cs.evidenceUrl,
    ...(cs.consent.allowsClientName && cs.clientName ? { clientName: cs.clientName } : {}),
    publishedAt: cs.publishedAt.toISOString(),
  };
}

const slugBase = (title: string): string =>
  title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "") || "case-study";

/** `n` = 0 gives the plain slug; later attempts add a short suffix. */
export const slugFor = (title: string, n: number): string =>
  n === 0 ? slugBase(title) : `${slugBase(title)}-${String(n + 1)}`;
