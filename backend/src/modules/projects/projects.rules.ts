import type {
  ClosedReason,
  DocumentFormat,
  DocumentStatus,
  Milestone,
  Project,
  Stage,
} from "./projects.types.js";

/**
 * Rules for the delivery pipeline. Pure functions, so the transition table and the gates are tested without a
 * database. The service decides nothing that is written here.
 */

const FORWARD: Partial<Record<Stage, Stage>> = {
  intake: "assessment",
  assessment: "design",
  design: "agreement",
  agreement: "build",
  build: "handover",
  handover: "support",
};

/** Rework is allowed until the agreement is being made. Once building starts the only way back is a new project. */
const BACK: Partial<Record<Stage, Stage>> = {
  assessment: "intake",
  design: "assessment",
  agreement: "design",
};

export type StageProblem =
  | "SAME_STAGE"
  | "PROJECT_CLOSED"
  | "NOT_ACTIVE"
  | "NOT_ALLOWED"
  | "CLOSE_REASON_REQUIRED"
  | "COMPLETED_TOO_EARLY"
  | "SCOPE_REQUIRED"
  | "PRICE_REQUIRED"
  | "AGREEMENT_NOT_SIGNED";

export const STAGE_PROBLEM_TEXT: Record<StageProblem, string> = {
  SAME_STAGE: "The project is already at that stage.",
  PROJECT_CLOSED: "A closed project cannot be reopened. Start a new project instead.",
  NOT_ACTIVE: "Set the project to active before moving it.",
  NOT_ALLOWED: "A project moves one step at a time, and can step back only before the agreement.",
  CLOSE_REASON_REQUIRED: "Say why the project is closing.",
  COMPLETED_TOO_EARLY: "Only a project that reached handover can be closed as completed.",
  SCOPE_REQUIRED: "Write down what is included in the scope before moving to the agreement.",
  PRICE_REQUIRED: "Enter the quoted price before moving to the agreement.",
  AGREEMENT_NOT_SIGNED: "A signed agreement is required before the build can start.",
};

/** What the gates need to know about a project, beyond the project itself. */
export interface StageContext {
  hasSignedAgreement: boolean;
}

/** Returns the reason a move is refused, or null when it is allowed. */
export function stageProblem(
  project: Pick<Project, "stage" | "status" | "scope" | "pricing">,
  to: Stage,
  closedReason: ClosedReason | undefined,
  ctx: StageContext,
): StageProblem | null {
  if (project.stage === "closed") return "PROJECT_CLOSED";
  if (to === project.stage) return "SAME_STAGE";

  if (to === "closed") {
    if (closedReason === undefined) return "CLOSE_REASON_REQUIRED";
    if (closedReason === "completed" && project.stage !== "handover" && project.stage !== "support")
      return "COMPLETED_TOO_EARLY";
    return null; // closing is always possible, even from on hold
  }

  if (project.status !== "active") return "NOT_ACTIVE";
  if (FORWARD[project.stage] !== to && BACK[project.stage] !== to) return "NOT_ALLOWED";

  if (to === "agreement" && FORWARD[project.stage] === "agreement") {
    if (project.scope.included.length === 0) return "SCOPE_REQUIRED";
    if (project.pricing.quotedPriceRwf === undefined) return "PRICE_REQUIRED";
  }
  if (to === "build" && !ctx.hasSignedAgreement) return "AGREEMENT_NOT_SIGNED";
  return null;
}

/** The stages a project may move to now, for the staff screen. Gates are not evaluated here. */
export function nextStages(project: Pick<Project, "stage" | "status">): Stage[] {
  if (project.stage === "closed") return [];
  const out: Stage[] = [];
  if (project.status === "active") {
    const fwd = FORWARD[project.stage];
    const back = BACK[project.stage];
    if (back !== undefined) out.push(back);
    if (fwd !== undefined) out.push(fwd);
  }
  out.push("closed");
  return out;
}

/* ----- Money ----- */

export function expectedProfitRwf(
  project: Pick<Project, "pricing" | "estimate">,
): number | undefined {
  const { quotedPriceRwf } = project.pricing;
  const { internalCostRwf } = project.estimate;
  if (quotedPriceRwf === undefined || internalCostRwf === undefined) return undefined;
  return quotedPriceRwf - internalCostRwf;
}

export function milestoneTotals(milestones: readonly Milestone[]): {
  total: number;
  paid: number;
  outstanding: number;
} {
  const total = milestones.reduce((n, m) => n + m.amountRwf, 0);
  const paid = milestones.filter((m) => m.status === "paid").reduce((n, m) => n + m.amountRwf, 0);
  return { total, paid, outstanding: total - paid };
}

/** Milestones may not add up to more than the quoted price. Without a price there is nothing to compare. */
export function milestoneProblem(
  milestones: readonly Milestone[],
  quotedPriceRwf: number | undefined,
): string | null {
  if (quotedPriceRwf === undefined) return null;
  const { total } = milestoneTotals(milestones);
  return total > quotedPriceRwf
    ? "The payment milestones add up to more than the quoted price."
    : null;
}

/* ----- Documents ----- */

const DOCUMENT_MOVES: Record<DocumentStatus, readonly DocumentStatus[]> = {
  draft: ["sent"],
  sent: ["signed", "draft"],
  signed: [],
};

export const canMoveDocument = (from: DocumentStatus, to: DocumentStatus): boolean =>
  DOCUMENT_MOVES[from].includes(to);

const PDF_MAGIC = Buffer.from("%PDF-");
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

export const DOCUMENT_CONTENT_TYPES: Record<DocumentFormat, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

/**
 * Decides the format from the first bytes, not from what the browser claims. A file whose bytes do not match the
 * declared type is refused: it is staff-only, but it is still opened on staff laptops.
 */
export function sniffDocument(bytes: Buffer, declaredType: string): DocumentFormat | null {
  const type = declaredType.split(";")[0]?.trim().toLowerCase();
  if (type === DOCUMENT_CONTENT_TYPES.pdf && bytes.subarray(0, 5).equals(PDF_MAGIC)) return "pdf";
  if (type === DOCUMENT_CONTENT_TYPES.docx && bytes.subarray(0, 4).equals(ZIP_MAGIC)) return "docx";
  return null;
}

/** A file name safe to store and to put in a header: no path, no control or odd characters, right extension. */
export function safeFileName(raw: string, format: DocumentFormat): string {
  const base = (raw.split(/[\\/]/).pop() ?? "").normalize("NFKC");
  const stem = base
    .replace(/\.[A-Za-z0-9]{1,5}$/, "")
    .replace(/[^A-Za-z0-9 ._()-]/g, "")
    .replace(/\.{2,}/g, ".")
    .trim()
    .slice(0, 80);
  return `${stem === "" || stem === "." ? "document" : stem}.${format}`;
}

/* ----- Reviews ----- */

export const reviewReminderCutoff = (now: Date, days: number): Date =>
  new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

/** Which agreement state to show at a glance on the project list. */
export function agreementState(
  documents: readonly { kind: string; status: DocumentStatus }[],
): "none" | DocumentStatus {
  const agreements = documents.filter((d) => d.kind === "agreement");
  if (agreements.length === 0) return "none";
  if (agreements.some((d) => d.status === "signed")) return "signed";
  if (agreements.some((d) => d.status === "sent")) return "sent";
  return "draft";
}
