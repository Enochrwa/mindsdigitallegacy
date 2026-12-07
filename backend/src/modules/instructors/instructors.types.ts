/**
 * Instructor agreements (Sprint 8, L6). A guest instructor's material is published only after a written agreement is
 * on record (proposal section 8). The agreement text itself is lawyer work (F15); this module records WHICH version
 * of the text was accepted, WHEN, and WHO on staff recorded it. Raising the version asks everyone to accept again.
 */
export const CURRENT_AGREEMENT_VERSION = "2026-12";

export interface InstructorAgreement {
  id: string;
  userId: string;
  /** Which text was accepted. */
  version: string;
  acceptedAt: Date;
  /** The staff member who recorded the acceptance (a signed copy is kept off-platform). */
  recordedBy: string;
  /** Short plain note such as "signed PDF filed in the shared drive". No personal details. */
  note?: string | undefined;
  createdAt: Date;
}

export interface InstructorAgreementRepository {
  /** Newest first. */
  listForUser(userId: string): Promise<InstructorAgreement[]>;
  /** True when the user has an agreement at exactly this version. */
  hasVersion(userId: string, version: string): Promise<boolean>;
  record(input: {
    userId: string;
    version: string;
    acceptedAt: Date;
    recordedBy: string;
    note?: string | undefined;
    now: Date;
  }): Promise<InstructorAgreement>;
  /** For the owner column of the course list: which of these users have the current agreement. */
  withVersion(userIds: string[], version: string): Promise<Set<string>>;
  removeAllForUser(userId: string): Promise<number>;
}
