import type { Page } from "../../core/page.js";

export const CASE_STUDY_STATUSES = ["draft", "published"] as const;
export type CaseStudyStatus = (typeof CASE_STUDY_STATUSES)[number];

export const CONSENT_METHODS = ["written", "email", "signed_agreement", "other"] as const;
export type ConsentMethod = (typeof CONSENT_METHODS)[number];

/** The client's agreement to be shown. Kept on the record: who gave it, when, and how we know. */
export interface CaseStudyConsent {
  givenBy: string;
  /** Date the client agreed, YYYY-MM-DD. */
  givenOn: string;
  method: ConsentMethod;
  /** Where the proof is kept (a file name, a mail subject). Never the proof itself. */
  reference?: string | undefined;
  /** May the client's name be shown? When false the case study is anonymous. */
  allowsClientName: boolean;
  recordedBy: string;
  recordedAt: Date;
  /** Set when the client takes consent back. The case study is unpublished and cannot be published again. */
  withdrawnAt?: Date | undefined;
}

export interface CaseStudy {
  id: string;
  slug: string;
  title: string;
  sector: string;
  summary: string;
  challenge?: string | undefined;
  approach?: string | undefined;
  result?: string | undefined;
  /** An https link to something a visitor can check: the live product, a report, a testimonial. */
  evidenceUrl?: string | undefined;
  clientName?: string | undefined;
  projectId?: string | undefined;
  consent?: CaseStudyConsent | undefined;
  status: CaseStudyStatus;
  publishedAt?: Date | undefined;
  version: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export type CaseStudyContent = Pick<
  CaseStudy,
  | "title"
  | "sector"
  | "summary"
  | "challenge"
  | "approach"
  | "result"
  | "evidenceUrl"
  | "clientName"
  | "projectId"
>;

export interface CaseStudyListQuery {
  page: number;
  pageSize: number;
  status?: CaseStudyStatus | undefined;
  q?: string | undefined;
}

export class DuplicateSlugError extends Error {
  constructor() {
    super("duplicate slug");
  }
}

export interface CaseStudyRepository {
  /** Throws DuplicateSlugError when the slug is taken. */
  create(
    input: CaseStudyContent & { slug: string; createdBy: string },
    now: Date,
  ): Promise<CaseStudy>;
  findById(id: string): Promise<CaseStudy | null>;
  findPublishedBySlug(slug: string): Promise<CaseStudy | null>;
  listPublished(): Promise<CaseStudy[]>;
  list(query: CaseStudyListQuery): Promise<Page<CaseStudy>>;
  /** Applies the change only if the stored version equals `version`. */
  update(
    id: string,
    version: number,
    patch: Partial<CaseStudyContent> & { consent?: CaseStudyConsent },
    now: Date,
  ): Promise<CaseStudy | null>;
  /** Moves between draft and published only from `from`. Returns null if it is not in that state. */
  setStatus(
    id: string,
    from: CaseStudyStatus,
    to: CaseStudyStatus,
    now: Date,
  ): Promise<CaseStudy | null>;
  /** Records withdrawal and unpublishes in one step. */
  withdrawConsent(id: string, now: Date): Promise<CaseStudy | null>;
  /** Removes a draft. Published case studies are unpublished first. */
  remove(id: string): Promise<boolean>;
}
