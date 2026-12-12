/**
 * Internship programme client (Sprint 4). Types mirror backend/src/modules/internships/*.dto.ts.
 * The server decides who may do what; the helpers here only decide how things are worded and which
 * buttons are worth showing. Nothing in this file is a permission check.
 */
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { request } from "./api";

// ------------------------------------------------------------------ vocabulary

export const DEPARTMENTS = [
  "software_web",
  "mobile",
  "it_support",
  "cyber_awareness",
  "data_bi",
  "design",
  "marketing_content",
  "business_admin",
  "project_ops",
  "research_education",
] as const;
export type Department = (typeof DEPARTMENTS)[number];

export const DEPARTMENT_LABEL: Record<Department, string> = {
  software_web: "Software and web development",
  mobile: "Mobile application development",
  it_support: "IT support and networking",
  cyber_awareness: "Cybersecurity awareness and defensive IT",
  data_bi: "Data analysis and business intelligence",
  design: "UI/UX and graphic design",
  marketing_content: "Digital marketing and content",
  business_admin: "Business administration and customer relations",
  project_ops: "Project management and operations",
  research_education: "Research, innovation and digital education",
};

export const WORK_MODES = ["onsite", "remote", "hybrid"] as const;
export const COMPENSATION = ["unpaid", "stipend", "paid"] as const;
export type WorkMode = (typeof WORK_MODES)[number];
export type Compensation = (typeof COMPENSATION)[number];

export const MODE_LABEL: Record<WorkMode, string> = {
  onsite: "On site",
  remote: "Remote",
  hybrid: "Hybrid",
};
export const COMPENSATION_LABEL: Record<Compensation, string> = {
  unpaid: "Unpaid (learning placement)",
  stipend: "Stipend",
  paid: "Paid",
};

export const APPLICATION_STATUSES = [
  "submitted",
  "shortlisted",
  "interview",
  "offered",
  "accepted",
  "placed",
  "rejected",
  "withdrawn",
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** Plain words for the applicant. Never implies a place until it is really confirmed. */
export const APPLICANT_STATUS_TEXT: Record<ApplicationStatus, { label: string; help: string }> = {
  submitted: {
    label: "Received",
    help: "We have your application. Our team will review it.",
  },
  shortlisted: {
    label: "Shortlisted",
    help: "You have moved to the next stage. We will be in touch.",
  },
  interview: {
    label: "Interview stage",
    help: "We would like to talk to you. We will contact you about the time.",
  },
  offered: {
    label: "Offer made",
    help: "We have offered you a place. Read the agreement and accept or decline below.",
  },
  accepted: {
    label: "Offer accepted",
    help: "Thank you. Your placement is not confirmed until a supervisor and dates are set. We will email you.",
  },
  placed: {
    label: "Placement confirmed",
    help: "Your internship is set up. See the details under Your placements.",
  },
  rejected: {
    label: "Not selected",
    help: "We could not offer you a place this time. You are welcome to apply again.",
  },
  withdrawn: { label: "Withdrawn", help: "You withdrew this application." },
};

/** What staff may do next from each status. Mirrors the server table; the server has the final say. */
export const STAFF_NEXT: Record<
  ApplicationStatus,
  readonly ("shortlisted" | "interview" | "offered" | "rejected")[]
> = {
  submitted: ["shortlisted", "rejected"],
  shortlisted: ["interview", "offered", "rejected"],
  interview: ["offered", "rejected"],
  offered: ["rejected"],
  accepted: ["rejected"],
  placed: [],
  rejected: [],
  withdrawn: [],
};

export const STAFF_ACTION_LABEL: Record<
  "shortlisted" | "interview" | "offered" | "rejected",
  string
> = {
  shortlisted: "Shortlist",
  interview: "Move to interview",
  offered: "Make an offer",
  rejected: "Decline",
};

export const PLACEMENT_STATUS_LABEL: Record<string, string> = {
  active: "Active",
  completed: "Completed",
  ended_early: "Ended early",
  cancelled: "Cancelled",
};

export const isFinal = (s: ApplicationStatus): boolean =>
  s === "rejected" || s === "withdrawn" || s === "placed";

// ------------------------------------------------------------------------ DTOs

export interface ScreeningQuestion {
  id: string;
  label: string;
  kind: "text" | "yes_no" | "choice";
  required: boolean;
  options?: string[];
}

export interface ScreeningAnswer {
  questionId: string;
  answer: string;
}

export interface LabelledAnswer extends ScreeningAnswer {
  question: string;
}

export interface PublicPosting {
  skills: string[];
  responsibilities: string[];
  whoCanApply: string[];
  perks: string[];
  startsOn?: string;
  screeningQuestions: ScreeningQuestion[];
  id: string;
  slug: string;
  title: string;
  department: Department;
  summary: string;
  description: string;
  requirements: string[];
  learningGoals: string[];
  mode: WorkMode;
  location: string;
  durationWeeks: number;
  hoursPerWeek: number;
  compensation: Compensation;
  compensationNote: string;
  minAge: 16 | 18;
  slots: number;
  opensAt?: string;
  closesAt?: string;
  notice: string;
}

export interface ApplicantApplication {
  answers?: LabelledAnswer[];
  id: string;
  posting: { id: string; slug: string; title: string; department: Department } | null;
  status: ApplicationStatus;
  statement: string;
  links: string[];
  availableFrom?: string;
  under18: boolean;
  guardian?: { name: string; relationship: string; verified: boolean };
  messageToApplicant?: string;
  timeline: { at: string; status: ApplicationStatus }[];
  agreementAcceptedAt?: string;
  canWithdraw: boolean;
  canAccept: boolean;
  agreementVersion: string;
  createdAt: string;
}

export interface ApplicantPlacement {
  id: string;
  posting: { slug: string; title: string } | null;
  supervisor: { name: string } | null;
  startsOn: string;
  endsOn: string;
  status: string;
  outcomeSummary?: string;
  /** True once the supervisor or staff made the completion letter available. */
  letterReady: boolean;
  feedback: { at: string; text: string; rating?: number }[];
}

/** What the supervisor or staff record when a placement ends as completed (Sprint 10, M3). */
export interface CompletionRecord {
  learningOutcomes: string[];
  projectLinks: string[];
  letterFeedbackAt: string[];
  letterShareable: boolean;
  recordedAt: string;
}

export interface CompletionLetter {
  internName: string;
  roleTitle: string;
  department: string;
  startsOn: string;
  endsOn: string;
  learningOutcomes: string[];
  projectLinks: string[];
  supervisorComments: string[];
  statement: string;
  disclaimer: string;
  supervisorName: string | null;
}

export type CompletionInput = Omit<CompletionRecord, "recordedAt">;

/** Problems with a completion form, in plain words. Empty means it can be sent. */
export function completionProblems(input: { outcomes: string[]; links: string[] }): string[] {
  const out: string[] = [];
  if (input.outcomes.length === 0) out.push("Add at least one thing the intern learned or did.");
  if (input.outcomes.length > 8) out.push("Keep it to 8 learning outcomes.");
  if (input.outcomes.some((o) => o.length < 3 || o.length > 200))
    out.push("Each learning outcome needs 3 to 200 characters.");
  if (input.links.length > 5) out.push("Keep it to 5 project links.");
  if (input.links.some((l) => !/^https:\/\/[^\s/]+\S*$/.test(l) || l.length > 300))
    out.push("Each project link must start with https://.");
  return out;
}

export interface SupervisorPlacement {
  id: string;
  postingTitle?: string;
  intern: { displayName: string; email: string } | null;
  startsOn: string;
  endsOn: string;
  status: string;
  completion: CompletionRecord | null;
  feedback: { at: string; text: string; rating?: number; visibleToIntern: boolean }[];
}

export interface ApplyInput {
  answers?: ScreeningAnswer[];
  useProfile?: boolean;
  statement: string;
  links: string[];
  availableFrom?: string;
  under18: boolean;
  guardian?: { name: string; relationship: string; contact: string };
  consent: true;
  privacyNoticeVersion: string;
}

// ------------------------------------------------------- search, profile, alerts

export interface SkillMatch {
  percent: number;
  matched: string[];
  missing: string[];
}

export interface PostingView extends PublicPosting {
  facts: {
    isNew: boolean;
    closingSoon: boolean;
    daysLeft: number | null;
    earlyApplicant: boolean;
    postedDaysAgo: number;
  };
  applicants: number;
  placesOpen: number;
  match?: SkillMatch;
  saved: boolean;
}

export const SORTS = ["newest", "closing", "shortest", "most_places", "best_match"] as const;
export type Sort = (typeof SORTS)[number];
export const SORT_LABEL: Record<Sort, string> = {
  newest: "Newest first",
  closing: "Closing soonest",
  shortest: "Shortest first",
  most_places: "Most places",
  best_match: "Best match for my skills",
};

/** What the search page keeps in its address, so a search can be shared or bookmarked. */
export interface Filters {
  q?: string;
  department?: Department;
  mode?: WorkMode;
  compensation?: Compensation;
  under18?: boolean;
  closingSoon?: boolean;
  sort?: Sort;
}

const oneOf = <T extends string>(allowed: readonly T[], value: unknown): T | undefined =>
  allowed.find((a) => a === value);

/** Reads filters from the address, ignoring anything unknown (a hand-edited link must not break the page). */
export function parseFilters(raw: Record<string, unknown>): Filters {
  const out: Filters = {};
  const q = typeof raw["q"] === "string" ? raw["q"].slice(0, 80) : "";
  if (q !== "") out.q = q;
  const department = oneOf(DEPARTMENTS, raw["department"]);
  if (department) out.department = department;
  const mode = oneOf(WORK_MODES, raw["mode"]);
  if (mode) out.mode = mode;
  const compensation = oneOf(COMPENSATION, raw["compensation"]);
  if (compensation) out.compensation = compensation;
  if (raw["under18"] === true) out.under18 = true;
  if (raw["closingSoon"] === true) out.closingSoon = true;
  const sort = oneOf(SORTS, raw["sort"]);
  if (sort && sort !== "newest") out.sort = sort;
  return out;
}

export function searchQueryString(f: Filters, page: number): string {
  const params = new URLSearchParams();
  const q = f.q?.trim();
  if (q) params.set("q", q);
  if (f.department) params.set("department", f.department);
  if (f.mode) params.set("mode", f.mode);
  if (f.compensation) params.set("compensation", f.compensation);
  if (f.under18) params.set("openToUnder18", "true");
  if (f.closingSoon) params.set("closingSoon", "true");
  if (f.sort) params.set("sort", f.sort);
  if (page > 1) params.set("page", String(page));
  const text = params.toString();
  return text === "" ? "" : `?${text}`;
}

export interface SearchResponse {
  items: PostingView[];
  total: number;
  page: number;
  pageSize: number;
  facets: {
    department: Record<string, number>;
    mode: Record<string, number>;
    compensation: Record<string, number>;
  };
  sort: Sort;
}

export interface PostingDetail {
  posting: PostingView;
  similar: PostingView[];
  applied: { id: string; status: ApplicationStatus } | null;
}

export type ApplyBlocker =
  "SIGN_IN" | "VERIFY_EMAIL" | "TOO_YOUNG" | "POSTING_CLOSED" | "ALREADY_APPLIED" | "TOO_MANY_OPEN";

export interface ApplyCheck {
  signedIn: boolean;
  canApply: boolean;
  blockers: ApplyBlocker[];
  application: { id: string; status: ApplicationStatus } | null;
  openApplications: number;
  maxOpenApplications: number;
  profileComplete: boolean;
  hasDraft: boolean;
  saved: boolean;
  match: SkillMatch | null;
}

export const EDUCATION_LEVELS = ["secondary", "tvet", "university", "graduate", "other"] as const;
export type EducationLevel = (typeof EDUCATION_LEVELS)[number];
export const EDUCATION_LABEL: Record<EducationLevel, string> = {
  secondary: "Secondary school",
  tvet: "TVET or vocational",
  university: "University student",
  graduate: "University graduate",
  other: "Other",
};

export interface ProfileInput {
  headline: string;
  educationLevel: EducationLevel;
  institution: string;
  field: string;
  graduationYear?: number;
  skills: string[];
  links: string[];
  about: string;
  availableFrom?: string;
  hoursPerWeek?: number;
}
export type InternshipProfile = ProfileInput;

export interface AlertSettings {
  departments: Department[];
  modes: WorkMode[];
  keywords: string;
  active: boolean;
}

export interface Draft {
  statement: string;
  links: string[];
  answers: ScreeningAnswer[];
  availableFrom?: string;
  updatedAt: string;
}

/** Skills typed as "Excel, Python; figma" become a clean list without repeats. */
export function parseSkills(text: string, max: number): string[] {
  const seen = new Map<string, string>();
  for (const raw of text.split(/[,;\n]/)) {
    const skill = raw.trim().replace(/\s+/g, " ");
    if (skill.length >= 2 && !seen.has(skill.toLowerCase())) {
      seen.set(skill.toLowerCase(), skill.slice(0, 40));
    }
  }
  return [...seen.values()].slice(0, max);
}

/** The first required screening question without an answer, or null. */
export function unanswered(
  questions: readonly ScreeningQuestion[],
  answers: Record<string, string>,
): ScreeningQuestion | null {
  return questions.find((q) => q.required && (answers[q.id] ?? "").trim() === "") ?? null;
}

/** Only answers to questions the posting still asks, and only filled ones. */
export function answerList(
  questions: readonly ScreeningQuestion[],
  answers: Record<string, string>,
): ScreeningAnswer[] {
  return questions.flatMap((q) => {
    const answer = (answers[q.id] ?? "").trim();
    return answer === "" ? [] : [{ questionId: q.id, answer }];
  });
}

// --------------------------------------------------- the staff question editor

export interface QuestionDraft {
  id: string;
  label: string;
  kind: ScreeningQuestion["kind"];
  required: boolean;
  /** Choices typed one per line. */
  options: string;
}

export const toDraft = (q: ScreeningQuestion): QuestionDraft => ({
  id: q.id,
  label: q.label,
  kind: q.kind,
  required: q.required,
  options: (q.options ?? []).join("\n"),
});

/** Blank rows are dropped; options are sent only for choice questions (the server refuses them otherwise). */
export function toQuestions(drafts: readonly QuestionDraft[]): ScreeningQuestion[] {
  return drafts
    .filter((d) => d.label.trim() !== "")
    .map((d) => ({
      id: d.id,
      label: d.label.trim(),
      kind: d.kind,
      required: d.required,
      ...(d.kind === "choice"
        ? {
            options: d.options
              .split(/\r?\n/)
              .map((o) => o.trim())
              .filter((o) => o !== ""),
          }
        : {}),
    }));
}

/** An id that stays stable when other questions are removed, so saved answers keep their meaning. */
export function nextQuestionId(drafts: readonly QuestionDraft[]): string {
  const used = new Set(drafts.map((d) => d.id));
  let n = 1;
  while (used.has(`q${String(n)}`)) n += 1;
  return `q${String(n)}`;
}

// ------------------------------------------------------------------------- API

export const internshipsApi = {
  list: (page = 1, filters: Filters = {}) =>
    request<SearchResponse>("GET", `/internships${searchQueryString(filters, page)}`),
  get: (slug: string) => request<PostingDetail>("GET", `/internships/${encodeURIComponent(slug)}`),
  applyCheck: (slug: string) =>
    request<ApplyCheck>("GET", `/internships/${encodeURIComponent(slug)}/apply-check`),
  saved: () => request<{ items: (PostingView & { open: boolean })[] }>("GET", "/internships/saved"),
  save: (slug: string) =>
    request<undefined>("PUT", `/internships/${encodeURIComponent(slug)}/save`, {}),
  unsave: (slug: string) =>
    request<undefined>("DELETE", `/internships/${encodeURIComponent(slug)}/save`),
  profile: () =>
    request<{ profile: InternshipProfile | null; complete: boolean }>(
      "GET",
      "/internships/profile/me",
    ),
  saveProfile: (input: ProfileInput) =>
    request<{ profile: InternshipProfile; complete: boolean }>(
      "PUT",
      "/internships/profile/me",
      input,
    ),
  deleteProfile: () => request<undefined>("DELETE", "/internships/profile/me"),
  alert: () => request<{ alert: AlertSettings | null }>("GET", "/internships/alerts/me"),
  saveAlert: (input: AlertSettings) =>
    request<{ alert: AlertSettings }>("PUT", "/internships/alerts/me", input),
  deleteAlert: () => request<undefined>("DELETE", "/internships/alerts/me"),
  draft: (slug: string) =>
    request<{ draft: Draft | null }>("GET", `/internships/${encodeURIComponent(slug)}/draft`),
  deleteDraft: (slug: string) =>
    request<undefined>("DELETE", `/internships/${encodeURIComponent(slug)}/draft`),
  saveDraft: (slug: string, input: Omit<Draft, "updatedAt">) =>
    request<{ savedAt: string }>("PUT", `/internships/${encodeURIComponent(slug)}/draft`, input),
  apply: (slug: string, input: ApplyInput) =>
    request<{ application: ApplicantApplication }>(
      "POST",
      `/internships/${encodeURIComponent(slug)}/apply`,
      input,
    ),
  myApplications: () =>
    request<{ items: ApplicantApplication[] }>("GET", "/internships/applications/me"),
  withdraw: (id: string) =>
    request<{ application: ApplicantApplication }>(
      "POST",
      `/internships/applications/${encodeURIComponent(id)}/withdraw`,
      {},
    ),
  accept: (id: string, agreementVersion: string) =>
    request<{ application: ApplicantApplication }>(
      "POST",
      `/internships/applications/${encodeURIComponent(id)}/accept`,
      { agreementVersion },
    ),
  myPlacements: () => request<{ items: ApplicantPlacement[] }>("GET", "/internships/placements/me"),
  supervisorPlacements: () =>
    request<{ items: SupervisorPlacement[] }>("GET", "/supervisor/placements"),
  saveCompletion: (id: string, input: CompletionInput) =>
    request<{ placement: SupervisorPlacement | null }>(
      "PUT",
      `/supervisor/placements/${encodeURIComponent(id)}/completion`,
      input,
    ),
  myLetter: (id: string) =>
    request<{ letter: CompletionLetter }>(
      "GET",
      `/internships/placements/${encodeURIComponent(id)}/completion-letter`,
    ),
  addFeedback: (id: string, input: { text: string; rating?: number; visibleToIntern: boolean }) =>
    request<{ placement: SupervisorPlacement | null }>(
      "POST",
      `/supervisor/placements/${encodeURIComponent(id)}/feedback`,
      input,
    ),
};

export const KEYS = {
  postings: ["internships", "postings"] as const,
  check: (slug: string) => ["internships", "check", slug] as const,
  saved: ["internships", "saved"] as const,
  profile: ["internships", "profile"] as const,
  alert: ["internships", "alert"] as const,
  draft: (slug: string) => ["internships", "draft", slug] as const,
  posting: (slug: string) => ["internships", "posting", slug] as const,
  mine: ["internships", "mine"] as const,
  placements: ["internships", "placements"] as const,
  supervisor: ["internships", "supervisor"] as const,
};

/**
 * The public list, a page at a time, so every published internship can be reached. The answer is personal
 * (saved, match), so the key includes who is looking.
 */
export function usePostings(filters: Filters = {}, viewer = "anonymous") {
  return useInfiniteQuery({
    queryKey: [...KEYS.postings, viewer, filters],
    enabled: typeof window !== "undefined",
    staleTime: 30_000,
    initialPageParam: 1,
    placeholderData: keepPreviousData,
    queryFn: async ({ pageParam }) => {
      const r = await internshipsApi.list(pageParam, filters);
      if (!r.ok) throw new Error(r.reason);
      return r.data;
    },
    getNextPageParam: (last) =>
      last.page * last.pageSize < last.total ? last.page + 1 : undefined,
  });
}

export function usePosting(slug: string, viewer = "anonymous") {
  return useQuery({
    queryKey: [...KEYS.posting(slug), viewer],
    enabled: typeof window !== "undefined",
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const r = await internshipsApi.get(slug);
      if (!r.ok)
        throw new Error(r.reason === "rejected" ? `rejected:${String(r.status)}` : r.reason);
      return r.data;
    },
  });
}

// --------------------------------------------------------------------- helpers

/** "8 weeks, about 20 hours a week". */
export function workload(p: Pick<PublicPosting, "durationWeeks" | "hoursPerWeek">): string {
  return `${String(p.durationWeeks)} weeks, about ${String(p.hoursPerWeek)} hours a week`;
}

/** One link per line, trimmed, blanks dropped, duplicates removed. */
export function parseLinks(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l !== ""),
    ),
  ];
}

/** First problem with a list of links, or null. Mirrors the server rule: https only, no credentials. */
export function linkProblem(links: readonly string[]): string | null {
  if (links.length > 5) return "Add at most 5 links.";
  for (const raw of links) {
    try {
      const url = new URL(raw);
      if (url.protocol !== "https:" || url.username !== "" || url.password !== "") {
        return "Links must start with https:// and contain no password.";
      }
    } catch {
      return `"${raw.slice(0, 40)}" is not a valid link.`;
    }
  }
  return null;
}

export const STATEMENT_MIN = 50;
export const STATEMENT_MAX = 2000;

export function statementProblem(text: string): string | null {
  const length = text.trim().length;
  if (length < STATEMENT_MIN) {
    return `Tell us a little more: at least ${String(STATEMENT_MIN)} characters (you have ${String(length)}).`;
  }
  if (length > STATEMENT_MAX) return `Keep it under ${String(STATEMENT_MAX)} characters.`;
  return null;
}

/** Friendly text for the refusals an application can get back. */
export function applyFailureText(code: string | undefined, reason: string): string {
  switch (code) {
    case "TOO_YOUNG":
      return "You do not meet the minimum age for this internship.";
    case "GUARDIAN_REQUIRED":
      return "Applicants under 18 must name a parent or guardian.";
    case "GUARDIAN_NOT_ALLOWED":
      return "Guardian details are only for applicants under 18.";
    case "MISSING_ANSWER":
      return "Please answer every required question.";
    case "BAD_ANSWER":
      return "One of your answers is not valid. Check the questions and try again.";
    case "TOO_MANY_OPEN":
      return "You have too many applications waiting. Withdraw one before applying again.";
    case "POSTING_CLOSED":
    case "NOT_FOUND":
      return "This internship is no longer open for applications.";
    default:
      break;
  }
  if (reason === "account_not_active") return "Verify your email address before applying.";
  if (reason === "unauthenticated") return "Sign in to apply.";
  if (reason === "rate_limited") return "Too many attempts. Please wait a little and try again.";
  if (reason === "network")
    return "We could not reach the server. Check your connection and try again.";
  return "We could not submit your application. Please try again.";
}

// Rwanda is on UTC+2 all year (no daylight saving), so a "day" in the programme is a Kigali day.
const KIGALI_OFFSET_MS = 2 * 3_600_000;
const kigaliDayNumber = (ms: number): number => Math.floor((ms + KIGALI_OFFSET_MS) / 86_400_000);

/** The date an admin picks in "Opens" means from the first minute of that day in Kigali. */
export function startOfDayIso(date: string): string | null {
  const d = new Date(`${date}T00:00:00.000+02:00`);
  return date === "" || Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** The date an admin picks in "Closes" means until the last moment of that day in Kigali. */
export function endOfDayIso(date: string): string | null {
  const d = new Date(`${date}T23:59:59.999+02:00`);
  return date === "" || Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** The Kigali calendar date of a stored moment, in the shape a date input needs. */
export function dayInput(iso: string | undefined): string {
  if (iso === undefined) return "";
  return new Date(new Date(iso).getTime() + KIGALI_OFFSET_MS).toISOString().slice(0, 10);
}

/** True while a published posting is visible but not yet taking applications. */
export function opensLater(p: Pick<PublicPosting, "opensAt">, now = Date.now()): boolean {
  return p.opensAt !== undefined && new Date(p.opensAt).getTime() > now;
}

export function deadlinePassed(p: Pick<PublicPosting, "closesAt">, now = Date.now()): boolean {
  return p.closesAt !== undefined && new Date(p.closesAt).getTime() <= now;
}

/** Calendar days (in Kigali) until `iso`, or null when there is no deadline. Negative means passed. */
export function daysLeft(iso: string | undefined, now = Date.now()): number | null {
  if (iso === undefined) return null;
  const at = new Date(iso).getTime();
  return at <= now ? -1 : kigaliDayNumber(at) - kigaliDayNumber(now);
}

export function deadlineText(iso: string | undefined, now = Date.now()): string {
  const days = daysLeft(iso, now);
  if (days === null) return "Open until filled";
  if (days < 0) return "Closed";
  if (days === 0) return "Closes today";
  if (days === 1) return "Closes tomorrow";
  return `Closes in ${String(days)} days`;
}

export function dateText(iso: string | undefined): string {
  if (iso === undefined) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Kigali",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

/** Average of 1-5 ratings, one decimal, or null when there are none. */
export function averageRating(ratings: readonly (number | undefined)[]): number | null {
  const real = ratings.filter((r): r is number => r !== undefined);
  if (real.length === 0) return null;
  return Math.round((real.reduce((a, b) => a + b, 0) / real.length) * 10) / 10;
}

// ------------------------------------------------------------------ agreement

/**
 * DRAFT agreement summary shown before an applicant accepts. It must be replaced by the text a Rwandan
 * lawyer approves (sprint plan F5, F6). The version string must match the backend's AGREEMENT_VERSION.
 */
export const AGREEMENT_DRAFT = {
  version: "2026-11-draft",
  points: [
    "This is a supervised learning placement. It is not a job and does not promise future employment.",
    "You will have a named supervisor. Your tasks will match your level and learning goals.",
    "You agree to keep client and company information confidential, during and after the placement.",
    "Work you produce for MDL projects is handled as agreed in writing before you start (ownership terms to be confirmed).",
    "We keep your personal data only as described in our privacy notice and remove it when the retention period ends.",
    "Either side may end the placement early. We will tell you why if we do.",
    "If you are under 18, your parent or guardian must be verified by our team before the placement starts.",
  ],
} as const;

// ------------------------------------------------------------- staff (admin) DTOs

export interface AdminPosting extends PublicPosting {
  status: "draft" | "published" | "closed";
  supervisorIds: string[];
  supervisors: { id: string; name: string }[];
  createdAt: string;
  updatedAt: string;
  publishedAt?: string;
}

export interface AdminApplication {
  answers?: LabelledAnswer[];
  profile?: {
    headline: string;
    educationLevel: EducationLevel;
    institution: string;
    field: string;
    skills: string[];
    about: string;
  };
  matchPercent?: number;
  id: string;
  postingId: string;
  postingTitle?: string;
  applicant: { id: string; displayName: string; email: string; phone?: string } | null;
  status: ApplicationStatus;
  statement: string;
  links: string[];
  availableFrom?: string;
  under18: boolean;
  guardian?: { name: string; relationship: string; contact: string; verifiedAt?: string };
  messageToApplicant?: string;
  notes: { at: string; by: string; text: string; score?: number }[];
  averageScore?: number;
  timeline: { at: string; by: string; from: ApplicationStatus | null; to: ApplicationStatus }[];
  agreementAcceptedAt?: string;
  agreementVersion?: string;
  createdAt: string;
}

export interface AdminPlacement {
  id: string;
  applicationId: string;
  postingId: string;
  postingTitle?: string;
  intern: { id: string; displayName: string; email: string } | null;
  supervisor: { id: string; displayName: string };
  startsOn: string;
  endsOn: string;
  status: "active" | "completed" | "ended_early" | "cancelled";
  feedback: { at: string; by: string; text: string; rating?: number; visibleToIntern: boolean }[];
  outcomeSummary?: string;
  completion: CompletionRecord | null;
  endedAt?: string;
}

export interface SupervisorRow {
  id: string;
  displayName: string;
  email: string;
  active: number;
  capacity: number;
  available: number;
}

export interface InternshipStats {
  postings: Record<"draft" | "published" | "closed", number>;
  applications: Record<ApplicationStatus, number>;
  totalApplications: number;
  offerRate: number;
  activePlacements: number;
  supervisors: { id: string; name: string; active: number; capacity: number }[];
}

/** Splits a textarea into trimmed, non-empty lines (requirements, learning goals). */
export function parseLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== "");
}

/**
 * Early warnings for the posting form, mirroring the server's publish rule (supervisors x per-supervisor
 * limit). The server decides; this only saves a round trip.
 */
export function capacityHint(
  supervisors: number,
  slots: number,
  perSupervisor: number,
): string | null {
  if (supervisors === 0) return "Choose at least one supervisor before publishing.";
  const max = supervisors * perSupervisor;
  if (slots > max) {
    return `${String(supervisors)} supervisor(s) can guide at most ${String(max)} intern(s) at once. Add a supervisor or reduce the places.`;
  }
  return null;
}
