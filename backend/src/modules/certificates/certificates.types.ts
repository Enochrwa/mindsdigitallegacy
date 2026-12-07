import type { Page, PageRequest } from "../../core/page.js";

/**
 * A certificate of completion (Sprint 8, L4). The wording of what it may claim is for the lawyer (F5); the record
 * therefore holds only facts: a name, a course, a date and the competencies shown when the course was completed.
 */
export interface Certificate {
  id: string;
  /**
   * The public, unguessable identifier used in the verification link: 128 random bits, base64url (22 characters).
   * It is the only thing that identifies a certificate to the outside world; the internal id never leaves the server.
   */
  publicId: string;
  userId: string;
  courseId: string;
  /** Snapshots taken at issue time, so renaming a course or changing a display name later does not rewrite history. */
  learnerName: string;
  courseTitle: string;
  competencies: string[];
  issuedAt: Date;
  /** The learner switched the public page off. */
  hidden: boolean;
  revokedAt?: Date | undefined;
  revokedBy?: string | undefined;
  revokeReason?: string | undefined;
}

export const PUBLIC_ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;

export interface CertificateListQuery extends PageRequest {
  status?: "valid" | "revoked" | undefined;
}

export interface CertificateRepository {
  /** Creates the certificate, or returns the one this learner already holds for the course (unique index). */
  create(input: Omit<Certificate, "id" | "hidden">): Promise<Certificate>;
  findById(id: string): Promise<Certificate | null>;
  findByPublicId(publicId: string): Promise<Certificate | null>;
  findForUserCourse(userId: string, courseId: string): Promise<Certificate | null>;
  listForUser(userId: string): Promise<Certificate[]>;
  setHidden(id: string, hidden: boolean): Promise<Certificate | null>;
  revoke(id: string, input: { by: string; at: Date; reason: string }): Promise<Certificate | null>;
  list(query: CertificateListQuery): Promise<Page<Certificate>>;
  removeAllForUser(userId: string): Promise<number>;
}
