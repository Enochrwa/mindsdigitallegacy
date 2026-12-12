import type { Page } from "../../core/page.js";

/**
 * Partner records (Sprint 10, M1). Proposal section 7 describes who partners are, section 8 how we work with
 * them. The rule this module enforces in code: no work or payment is recorded with a partner until a written
 * agreement is signed.
 *
 * NOTE: the proposal text is not in this repository, so the nine profile types below are the working list
 * from docs/22 and the founders' site wording. Check them against the proposal and edit this one constant.
 */
export const PROFILE_TYPES = [
  "university_college",
  "tvet_school",
  "employer",
  "government_agency",
  "ngo_community",
  "technology_vendor",
  "expert_mentor",
  "funder_investor",
  "media_events",
] as const;
export type ProfileType = (typeof PROFILE_TYPES)[number];

export const PROFILE_LABELS: Record<ProfileType, string> = {
  university_college: "University or college",
  tvet_school: "TVET or secondary school",
  employer: "Employer or company",
  government_agency: "Government institution or agency",
  ngo_community: "NGO or community organisation",
  technology_vendor: "Technology company or vendor",
  expert_mentor: "Individual expert or mentor",
  funder_investor: "Funder or investor",
  media_events: "Media or events organiser",
};

/** The seven collaboration models of proposal section 8. */
export const COLLABORATION_MODELS = [
  "co_founder",
  "technical",
  "training",
  "institutional",
  "consultant",
  "mentor",
  "investor",
] as const;
export type CollaborationModel = (typeof COLLABORATION_MODELS)[number];

export const MODEL_LABELS: Record<CollaborationModel, string> = {
  co_founder: "Co-founder",
  technical: "Technical partner",
  training: "Training partner",
  institutional: "Institutional partner",
  consultant: "Consultant",
  mentor: "Mentor",
  investor: "Investor",
};

export const AGREEMENT_STATUSES = ["none", "drafted", "signed"] as const;
export type AgreementStatus = (typeof AGREEMENT_STATUSES)[number];

/** `working` is only reachable with a signed agreement (see partners.rules.ts). */
export const PARTNER_STATUSES = ["prospect", "in_talks", "working", "paused", "ended"] as const;
export type PartnerStatus = (typeof PARTNER_STATUSES)[number];

/** `work` and `payment` notes record real commitments, so they need a signed agreement. */
export const PARTNER_NOTE_KINDS = ["note", "work", "payment"] as const;
export type PartnerNoteKind = (typeof PARTNER_NOTE_KINDS)[number];

export interface PartnerNote {
  id: string;
  kind: PartnerNoteKind;
  text: string;
  by: string;
  at: Date;
}

export interface PartnerAgreement {
  status: AgreementStatus;
  /** Date on the signed copy, YYYY-MM-DD. Only with `signed`. */
  signedOn?: string | undefined;
  signedByName?: string | undefined;
  /** Where the signed copy is kept (a file name). Never the file itself. */
  reference?: string | undefined;
  updatedBy?: string | undefined;
  updatedAt?: Date | undefined;
}

export interface Partner {
  id: string;
  name: string;
  profileType: ProfileType;
  models: CollaborationModel[];
  status: PartnerStatus;
  /** Contact at the partner. Staff-only personal data of a non-user; deleted with the record. */
  contactName?: string | undefined;
  contactEmail?: string | undefined;
  agreement: PartnerAgreement;
  /** Public blurb. Shown only when `listPublicly` is on, the partner is working and the agreement is signed. */
  publicBlurb?: string | undefined;
  /** The partner agreed in writing to be named on the website (proposal s20). */
  listPublicly: boolean;
  leadIds: string[];
  notes: PartnerNote[];
  version: number;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface NewPartner {
  name: string;
  profileType: ProfileType;
  models: CollaborationModel[];
  contactName?: string | undefined;
  contactEmail?: string | undefined;
  leadIds: string[];
  createdBy: string;
}

export interface PartnerEdit {
  name?: string;
  profileType?: ProfileType;
  models?: CollaborationModel[];
  status?: PartnerStatus;
  contactName?: string | null;
  contactEmail?: string | null;
  agreement?: PartnerAgreement;
  publicBlurb?: string | null;
  listPublicly?: boolean;
  leadIds?: string[];
}

export interface PartnerListQuery {
  page: number;
  pageSize: number;
  status?: PartnerStatus | undefined;
  profileType?: ProfileType | undefined;
  model?: CollaborationModel | undefined;
  q?: string | undefined;
}

export interface PartnerRepository {
  create(input: NewPartner, now: Date): Promise<Partner>;
  findById(id: string): Promise<Partner | null>;
  list(query: PartnerListQuery): Promise<Page<Partner>>;
  /** Partners that may be shown publicly: working, agreement signed, and listing allowed. */
  listPublic(): Promise<Partner[]>;
  countByStatus(): Promise<Record<PartnerStatus, number>>;
  /** Applies the edit only if the stored version equals `version`. Null when gone or stale. */
  edit(id: string, version: number, edit: PartnerEdit, now: Date): Promise<Partner | null>;
  addNote(id: string, note: PartnerNote, now: Date): Promise<Partner | null>;
  remove(id: string): Promise<boolean>;
}
