import { useQuery } from "@tanstack/react-query";
import { request } from "./api";
import type { ApiResult } from "./api";
import type { Page } from "./admin";

/**
 * Client delivery (Sprint 9): projects, case studies and group training. Types mirror the API's DTOs
 * (backend/src/modules/projects/projects.dto.ts and friends); labels live here so the screens never invent them.
 */

/* ----- Projects ----- */

export const STAGES = [
  "intake",
  "assessment",
  "design",
  "agreement",
  "build",
  "handover",
  "support",
  "closed",
] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABEL: Record<Stage, string> = {
  intake: "Intake",
  assessment: "Assessment",
  design: "Design",
  agreement: "Agreement",
  build: "Build",
  handover: "Handover and training",
  support: "Support and review",
  closed: "Closed",
};

export const PROJECT_STATUSES = ["active", "on_hold", "cancelled"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export const STATUS_LABEL: Record<ProjectStatus, string> = {
  active: "Active",
  on_hold: "On hold",
  cancelled: "Cancelled",
};

export const CLOSED_REASONS = ["completed", "declined", "beyond_competence", "cancelled"] as const;
export type ClosedReason = (typeof CLOSED_REASONS)[number];
export const CLOSED_REASON_LABEL: Record<ClosedReason, string> = {
  completed: "Completed",
  declined: "Declined",
  beyond_competence: "Beyond our competence",
  cancelled: "Cancelled",
};

export type MilestoneStatus = "planned" | "invoiced" | "paid";
export const MILESTONE_STATUSES: readonly MilestoneStatus[] = ["planned", "invoiced", "paid"];

export type DocumentKind = "proposal" | "agreement";
export type DocumentStatus = "draft" | "sent" | "signed";
export const DOCUMENT_KIND_LABEL: Record<DocumentKind, string> = {
  proposal: "Proposal",
  agreement: "Agreement",
};

export interface Milestone {
  id: string;
  title: string;
  amountRwf: number;
  dueOn?: string | undefined;
  status: MilestoneStatus;
}

export interface ProjectDocument {
  id: string;
  kind: DocumentKind;
  fileName: string;
  format: "pdf" | "docx";
  size: number;
  status: DocumentStatus;
  sentAt?: string | undefined;
  signedAt?: string | undefined;
  signedByName?: string | undefined;
  signedOn?: string | undefined;
  createdAt: string;
}

export interface ProjectSummary {
  id: string;
  title: string;
  stage: Stage;
  status: ProjectStatus;
  client: { id: string; name: string } | null;
  ownerId?: string | undefined;
  updatedAt: string;
  createdAt: string;
  handoverAt?: string | undefined;
  reviewed: boolean;
}

export type ProjectList = Page<ProjectSummary> & { counts: Record<Stage, number> };

export interface ProjectNote {
  id: string;
  kind: "note" | "issue";
  text: string;
  by: string;
  at: string;
}

export interface ProjectDetail {
  id: string;
  clientId: string;
  client: {
    id: string;
    name: string;
    contactName: string;
    email: string;
    phone?: string | undefined;
    sector?: string | undefined;
  } | null;
  title: string;
  stage: Stage;
  status: ProjectStatus;
  closedReason?: ClosedReason | undefined;
  intake: {
    service: string;
    sector?: string | undefined;
    currentProcess?: string | undefined;
    budgetBand?: string | undefined;
    timeline?: string | undefined;
    message: string;
  };
  scope: { included: string[]; excluded: string[] };
  estimate: { hours?: number | undefined; internalCostRwf?: number | undefined };
  pricing: { quotedPriceRwf?: number | undefined };
  ownerId?: string | undefined;
  memberIds: string[];
  organisationId?: string | undefined;
  milestones: Milestone[];
  notes: ProjectNote[];
  stageHistory: { from: Stage; to: Stage; by: string; at: string; reason?: string | undefined }[];
  handoverAt?: string | undefined;
  reviewReminderAt?: string | undefined;
  review?:
    | {
        rating: number;
        comment?: string | undefined;
        wouldRecommend?: boolean | undefined;
        submittedAt: string;
      }
    | undefined;
  version: number;
  createdAt: string;
  updatedAt: string;
  expectedProfitRwf?: number | undefined;
  paymentTotals: { total: number; paid: number; outstanding: number };
  nextStages: Stage[];
  agreement: "none" | DocumentStatus;
  documents: ProjectDocument[];
  staffNames: Record<string, string>;
}

export interface StaffOption {
  id: string;
  displayName: string;
}

/** Display labels for the intake codes. Kept beside `BUDGET_BANDS` and `TIMELINES` in leads.ts. */
export const BUDGET_BAND_LABEL: Record<string, string> = {
  under_500k: "Under 500,000 RWF",
  "500k_2m": "500,000 to 2 million RWF",
  "2m_5m": "2 to 5 million RWF",
  over_5m: "Over 5 million RWF",
  unsure: "Not sure yet",
};
export const TIMELINE_LABEL: Record<string, string> = {
  asap: "As soon as possible",
  within_1_month: "Within a month",
  "1_3_months": "In 1 to 3 months",
  "3_6_months": "In 3 to 6 months",
  flexible: "No fixed date",
};

/* ----- Helpers ----- */

export const formatRwf = (n: number | undefined): string =>
  n === undefined ? "-" : `${new Intl.NumberFormat("en-GB").format(n)} RWF`;

export const formatSize = (bytes: number): string =>
  bytes < 1024 * 1024
    ? `${String(Math.max(1, Math.round(bytes / 1024)))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

/** Reads a whole-number money or hours field. Empty means "not set"; anything else that is not a number is an error. */
export function parseAmount(raw: string): number | undefined | "invalid" {
  const t = raw.replace(/[\s,]/g, "");
  if (t === "") return undefined;
  if (!/^\d{1,11}$/.test(t)) return "invalid";
  return Number(t);
}

/** One entry per non-empty line, trimmed. */
export const toLines = (text: string): string[] =>
  text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "");

export const fromLines = (lines: readonly string[]): string => lines.join("\n");

/** A short, friendly id for a new milestone row (the server only needs it to be unique within the project). */
export const newMilestoneId = (): string =>
  `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export const mimeFor = (fileName: string): string | null => {
  const n = fileName.toLowerCase();
  if (n.endsWith(".pdf")) return "application/pdf";
  if (n.endsWith(".docx"))
    return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  return null;
};

/** Mirrors the server's checks so a person is told before the upload, not after. */
export const DOCUMENT_MAX_BYTES = 5 * 1024 * 1024;

export function documentProblem(file: { name: string; size: number }): string | null {
  if (mimeFor(file.name) === null) return "Choose a PDF or a Word (.docx) file.";
  if (file.size === 0) return "That file is empty.";
  if (file.size > DOCUMENT_MAX_BYTES) return "That file is larger than 5 MB.";
  return null;
}

/* ----- Case studies (public) ----- */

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

export function useCaseStudies() {
  return useQuery({
    queryKey: ["case-studies"],
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<PublicCaseStudy[]> => {
      const r = await request<{ items: PublicCaseStudy[] }>("GET", "/case-studies");
      if (!r.ok) throw new Error("unavailable");
      return r.data.items;
    },
  });
}

/* ----- Client satisfaction link ----- */

export const previewReview = (token: string): Promise<ApiResult<{ projectTitle: string }>> =>
  request("GET", `/reviews/${encodeURIComponent(token)}`);

export const submitReview = (
  token: string,
  body: { rating: number; comment?: string; wouldRecommend?: boolean },
): Promise<ApiResult<{ received: true }>> =>
  request("POST", `/reviews/${encodeURIComponent(token)}`, body);

/* ----- Organisations (members and managers) ----- */

export interface InvitationPreview {
  organisationName: string;
  courses: string[];
}

export interface MyMembership {
  id: string;
  organisationId: string;
  status: "invited" | "joined" | "revoked" | "left";
  shareProgress: boolean | null;
  joinedAt?: string | undefined;
  organisation: { id: string; name: string };
}

export interface ReportLearner {
  userId: string;
  displayName: string;
  email: string;
  courses: {
    slug: string;
    title: string;
    status: "active" | "completed" | "withdrawn";
    completedAt?: string | undefined;
    quizzes: { lessonTitle: string; bestPercent: number; passed: boolean; attempts: number }[];
  }[];
  certificates: { courseTitle: string; issuedAt: string; valid: boolean }[];
}

export interface OrganisationReport {
  organisation: { id: string; name: string };
  generatedAt: string;
  courses: { slug: string; title: string }[];
  members: { pending: number; joined: number; sharing: number; notSharing: number };
  learners: ReportLearner[];
  totals: { completions: number; certificates: number };
}

export const previewInvitation = (token: string): Promise<ApiResult<InvitationPreview>> =>
  request("GET", `/organisations/invitations/${encodeURIComponent(token)}`);

export const acceptInvitation = (
  token: string,
  shareProgress: boolean,
): Promise<ApiResult<{ membership: { id: string } }>> =>
  request("POST", `/organisations/invitations/${encodeURIComponent(token)}/accept`, {
    shareProgress,
  });

export const myMemberships = (): Promise<ApiResult<{ items: MyMembership[] }>> =>
  request("GET", "/organisations/mine");

export const setSharing = (id: string, shareProgress: boolean): Promise<ApiResult<unknown>> =>
  request("PUT", `/organisations/memberships/${encodeURIComponent(id)}/sharing`, {
    shareProgress,
  });

export const leaveOrganisation = (id: string): Promise<ApiResult<undefined>> =>
  request("DELETE", `/organisations/memberships/${encodeURIComponent(id)}`);

export const managedOrganisations = (): Promise<
  ApiResult<{ items: { id: string; name: string }[] }>
> => request("GET", "/organisations/managed");

export const organisationReport = (
  id: string,
): Promise<ApiResult<{ report: OrganisationReport }>> =>
  request("GET", `/organisations/${encodeURIComponent(id)}/report`);

export const reportCsvUrl = (baseUrl: string, id: string): string =>
  `${baseUrl}/api/v1/organisations/${encodeURIComponent(id)}/report.csv`;

/** One person per line: `email` or `email, Name`. Returns what to send and the lines that are not valid. */
export function parseInviteLines(text: string): {
  entries: { email: string; name?: string }[];
  bad: string[];
} {
  const entries: { email: string; name?: string }[] = [];
  const bad: string[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line === "") continue;
    const [email = "", ...rest] = line.split(/[,;\t]/);
    const name = rest.join(" ").trim();
    if (!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email.trim())) bad.push(line);
    else
      entries.push({
        email: email.trim().toLowerCase(),
        ...(name === "" ? {} : { name: name.slice(0, 120) }),
      });
  }
  return { entries, bad };
}
