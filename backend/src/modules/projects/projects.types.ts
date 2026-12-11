import type { Page } from "../../core/page.js";
import type { BudgetBand, Timeline } from "../leads/leads.schema.js";

/**
 * The delivery pipeline for a client project (proposal section 7). Staff move a project one step at a time;
 * the rules for what is allowed live in projects.rules.ts.
 */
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

/** `active` projects can move; `on_hold` and `cancelled` freeze the stage until staff change the status. */
export const PROJECT_STATUSES = ["active", "on_hold", "cancelled"] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const CLOSED_REASONS = ["completed", "declined", "beyond_competence", "cancelled"] as const;
export type ClosedReason = (typeof CLOSED_REASONS)[number];

export const MILESTONE_STATUSES = ["planned", "invoiced", "paid"] as const;
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];

export const NOTE_KINDS = ["note", "issue"] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];

/** A person or organisation we do work for. Staff-only data, kept after the originating lead expires. */
export interface Client {
  id: string;
  name: string;
  contactName: string;
  email: string;
  phone?: string | undefined;
  sector?: string | undefined;
  sourceLeadId?: string | undefined;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewClient {
  name: string;
  contactName: string;
  email: string;
  phone?: string | undefined;
  sector?: string | undefined;
  sourceLeadId?: string | undefined;
  createdBy: string;
}

/** What the client told us on the form, copied at conversion so it survives the lead's retention window. */
export interface Intake {
  service: string;
  sector?: string | undefined;
  currentProcess?: string | undefined;
  budgetBand?: BudgetBand | undefined;
  timeline?: Timeline | undefined;
  message: string;
}

export interface Milestone {
  id: string;
  title: string;
  amountRwf: number;
  dueOn?: string | undefined;
  status: MilestoneStatus;
}

export interface ProjectNote {
  id: string;
  kind: NoteKind;
  text: string;
  by: string;
  at: Date;
}

export interface StageChange {
  from: Stage;
  to: Stage;
  by: string;
  at: Date;
  reason?: string | undefined;
}

export interface Review {
  rating: number;
  comment?: string | undefined;
  wouldRecommend?: boolean | undefined;
  submittedAt: Date;
}

export interface Project {
  id: string;
  clientId: string;
  title: string;
  stage: Stage;
  status: ProjectStatus;
  closedReason?: ClosedReason | undefined;
  closedAt?: Date | undefined;
  sourceLeadId?: string | undefined;
  intake: Intake;
  scope: { included: string[]; excluded: string[] };
  estimate: { hours?: number | undefined; internalCostRwf?: number | undefined };
  pricing: { quotedPriceRwf?: number | undefined };
  ownerId?: string | undefined;
  memberIds: string[];
  /** Intern placements working on this project (internships module). */
  internPlacementIds: string[];
  /** The organisation training group linked to this project, when the work includes training. */
  organisationId?: string | undefined;
  milestones: Milestone[];
  notes: ProjectNote[];
  stageHistory: StageChange[];
  handoverAt?: Date | undefined;
  /** Set once the one-off "review is due" reminder to staff has been claimed. */
  reviewReminderAt?: Date | undefined;
  review?: Review | undefined;
  /** Bumped by every staff edit. A stale form is refused instead of overwriting a newer change. */
  version: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewProject {
  clientId: string;
  title: string;
  sourceLeadId?: string | undefined;
  intake: Intake;
  createdBy: string;
}

/** The staff-editable part of a project record (everything except stage, notes, review and history). */
export interface ProjectEdit {
  title?: string;
  status?: ProjectStatus;
  scope?: { included: string[]; excluded: string[] };
  estimate?: { hours?: number | undefined; internalCostRwf?: number | undefined };
  pricing?: { quotedPriceRwf?: number | undefined };
  ownerId?: string | null;
  memberIds?: string[];
  internPlacementIds?: string[];
  organisationId?: string | null;
  milestones?: Milestone[];
}

export interface ProjectListQuery {
  page: number;
  pageSize: number;
  stage?: Stage | undefined;
  status?: ProjectStatus | undefined;
  clientId?: string | undefined;
  ownerId?: string | undefined;
  q?: string | undefined;
}

export interface ClientRepository {
  create(input: NewClient, now: Date): Promise<Client>;
  findById(id: string): Promise<Client | null>;
  findByEmail(email: string): Promise<Client | null>;
  findMany(ids: string[]): Promise<Client[]>;
  /** Deletes the client record. True when it existed. */
  remove(id: string): Promise<boolean>;
}

export interface ProjectRepository {
  /**
   * Creates the project unless one already exists for `sourceLeadId`. Returns `created: false` with the existing
   * project in that case, so converting the same lead twice yields one project even under a race.
   */
  createFromLead(
    input: NewProject & { sourceLeadId: string },
    now: Date,
  ): Promise<{ project: Project; created: boolean }>;
  findById(id: string): Promise<Project | null>;
  findBySourceLead(leadId: string): Promise<Project | null>;
  list(query: ProjectListQuery): Promise<Page<Project>>;
  countByStage(): Promise<Record<Stage, number>>;
  /** Applies an edit only if the stored version equals `version`. Null when the project is gone or stale. */
  edit(id: string, version: number, edit: ProjectEdit, now: Date): Promise<Project | null>;
  /** Moves the stage only if it is still `from`. Null when it moved meanwhile. */
  moveStage(
    id: string,
    from: Stage,
    change: StageChange,
    patch: { closedReason?: ClosedReason; handoverAt?: Date },
  ): Promise<Project | null>;
  addNote(id: string, note: ProjectNote, now: Date): Promise<Project | null>;
  /** Stores a submitted client review once. Null when the project already has one or does not exist. */
  setReview(id: string, review: Review, now: Date): Promise<Project | null>;
  /** True for exactly one caller per project, which is what makes the staff reminder one-off. */
  claimReviewReminder(id: string, now: Date): Promise<boolean>;
  /** Projects at handover or support, handed over before `handedOverBefore`, with no review and no reminder yet. */
  dueForReviewReminder(handedOverBefore: Date, limit: number): Promise<Project[]>;
  listByClient(clientId: string): Promise<Project[]>;
  /** Deletes every project of a client (erasure). Returns how many. */
  removeByClient(clientId: string): Promise<number>;
}

/* ----- Documents (B3) ----- */

export const DOCUMENT_KINDS = ["proposal", "agreement"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

export const DOCUMENT_STATUSES = ["draft", "sent", "signed"] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export type DocumentFormat = "pdf" | "docx";

export interface ProjectDocument {
  id: string;
  projectId: string;
  kind: DocumentKind;
  fileName: string;
  format: DocumentFormat;
  size: number;
  status: DocumentStatus;
  sentAt?: Date | undefined;
  signedAt?: Date | undefined;
  /** Who signed for the client, typed by staff from the signed copy. */
  signedByName?: string | undefined;
  /** The date on the signed copy, as staff read it. */
  signedOn?: string | undefined;
  /** Where the bytes live: the private bucket, or the database when no bucket is configured. */
  storage: "bucket" | "database";
  uploadedBy: string;
  createdAt: Date;
}

export interface NewProjectDocument {
  projectId: string;
  kind: DocumentKind;
  fileName: string;
  format: DocumentFormat;
  size: number;
  storage: "bucket" | "database";
  uploadedBy: string;
}

export interface ProjectDocumentRepository {
  create(input: NewProjectDocument, bytes: Buffer | undefined, now: Date): Promise<ProjectDocument>;
  findById(id: string): Promise<ProjectDocument | null>;
  listForProject(projectId: string): Promise<ProjectDocument[]>;
  /** Bytes for database-stored files. Null for bucket files or an unknown id. */
  bytes(id: string): Promise<Buffer | null>;
  /** Moves the status only if it is still `from`. */
  setStatus(
    id: string,
    from: DocumentStatus,
    to: DocumentStatus,
    patch: { sentAt?: Date; signedAt?: Date; signedByName?: string; signedOn?: string },
  ): Promise<ProjectDocument | null>;
  /** Removes a document that is not signed. */
  remove(id: string): Promise<boolean>;
  hasSignedAgreement(projectId: string): Promise<boolean>;
  /** Deletes every document of a project, signed ones included. Only for erasing a client. */
  removeForProject(projectId: string): Promise<number>;
}

/* ----- Satisfaction review links (B6) ----- */

export interface ReviewRequest {
  id: string;
  projectId: string;
  /** SHA-256 of the token. The token itself is only ever in the email. */
  tokenHash: string;
  expiresAt: Date;
  usedAt?: Date | undefined;
  createdAt: Date;
}

export interface ReviewRequestRepository {
  create(
    input: { projectId: string; tokenHash: string; expiresAt: Date },
    now: Date,
  ): Promise<ReviewRequest>;
  /** Invalidates links not yet used for this project, so only the newest one works. */
  expireOpen(projectId: string, now: Date): Promise<void>;
  findByHash(tokenHash: string): Promise<ReviewRequest | null>;
  /** Marks the link used if it is still open. True for exactly one caller. */
  consume(tokenHash: string, now: Date): Promise<ReviewRequest | null>;
  /** Re-opens a link whose answer could not be stored. */
  release(id: string): Promise<void>;
  removeForProject(projectId: string): Promise<void>;
}
