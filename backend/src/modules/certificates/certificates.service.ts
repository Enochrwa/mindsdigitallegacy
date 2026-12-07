import { randomBytes } from "node:crypto";
import { AppError, notFound } from "../../core/errors.js";
import { ipPrefix } from "../../core/security/tokens.js";
import type { AuditLog } from "../audit/audit.js";
import type { RequestContext } from "../auth/auth.service.js";
import type { CatalogueRepository, EnrolmentRepository } from "../courses/courses.repository.js";
import type { UserRepository } from "../users/users.repository.js";
import type { Certificate, CertificateRepository } from "./certificates.types.js";

export interface CertificatesDeps {
  certificates: CertificateRepository;
  catalogue: CatalogueRepository;
  enrolments: EnrolmentRepository;
  users: Pick<UserRepository, "findById">;
  audit: AuditLog;
  now?: () => Date;
  /** Test hook: supply ids instead of random ones. */
  newPublicId?: () => string;
}

/** 128 random bits, base64url: 22 characters, unguessable and URL-safe. */
export const randomPublicId = (): string => randomBytes(16).toString("base64url");

/** Everything a stranger sees when verifying. No email, no account id, no dates beyond the issue day. */
export interface PublicCertificateDto {
  valid: true;
  name: string;
  course: string;
  issuedOn: string;
  competencies: string[];
}

/** The owner's own view. */
export interface OwnCertificateDto {
  id: string;
  publicId: string;
  course: { slug: string; title: string };
  name: string;
  issuedAt: string;
  competencies: string[];
  /** The public verification page is switched off by the learner. */
  hidden: boolean;
  revoked: boolean;
}

export interface StaffCertificateDto {
  id: string;
  publicId: string;
  learnerName: string;
  courseTitle: string;
  issuedAt: string;
  hidden: boolean;
  status: "valid" | "revoked";
  revokedAt?: string;
  revokeReason?: string;
}

/** The single answer for unknown, malformed, hidden and revoked ids, so the response never says which it was. */
const neutral = (): AppError =>
  new AppError(404, "CERTIFICATE_NOT_VERIFIED", "This certificate could not be verified.");

export function createCertificatesService(deps: CertificatesDeps) {
  const { certificates, catalogue, enrolments, audit } = deps;
  const now = deps.now ?? ((): Date => new Date());
  const makeId = deps.newPublicId ?? randomPublicId;

  async function own(c: Certificate): Promise<OwnCertificateDto> {
    const course = (await catalogue.findCoursesByIds([c.courseId]))[0];
    return {
      id: c.id,
      publicId: c.publicId,
      course: { slug: course?.slug ?? "", title: c.courseTitle },
      name: c.learnerName,
      issuedAt: c.issuedAt.toISOString(),
      competencies: c.competencies,
      hidden: c.hidden,
      revoked: c.revokedAt !== undefined,
    };
  }

  return {
    /**
     * Claims the certificate for a finished course. Idempotent. Refuses unless the course is complete under the L3 rule
     * (the enrolment's status is the single record of that), and never reissues a revoked certificate.
     */
    async claim(
      userId: string,
      courseSlug: string,
      ctx: RequestContext,
    ): Promise<OwnCertificateDto> {
      const course = await catalogue.findCourseBySlug(courseSlug);
      if (course === null) throw notFound();
      const existing = await certificates.findForUserCourse(userId, course.id);
      if (existing !== null) return own(existing);
      const enrolment = await enrolments.find(userId, course.id);
      if (enrolment === null || enrolment.status !== "completed")
        throw new AppError(
          409,
          "COURSE_NOT_COMPLETE",
          "Finish every required lesson, and pass every quiz, to earn the certificate.",
        );
      const user = await deps.users.findById(userId);
      if (user === null) throw notFound();
      const at = now();
      const created = await certificates.create({
        publicId: makeId(),
        userId,
        courseId: course.id,
        learnerName: user.displayName,
        courseTitle: course.title,
        competencies: enrolment.competencies ?? [],
        issuedAt: at,
      });
      await audit.append({
        at,
        actorId: userId,
        action: "certificate.issue",
        requestId: ctx.requestId,
        ipPrefix: ipPrefix(ctx.ip),
        outcome: "success",
        meta: { targetType: "certificate", targetId: created.id, courseSlug: course.slug },
      });
      return own(created);
    },

    async mine(userId: string): Promise<OwnCertificateDto[]> {
      return Promise.all((await certificates.listForUser(userId)).map(own));
    },

    /** The learner's own switch for the public page. Someone else's certificate answers "not found". */
    async setHidden(
      userId: string,
      id: string,
      hidden: boolean,
      ctx: RequestContext,
    ): Promise<OwnCertificateDto> {
      const found = await certificates.findById(id);
      if (found === null || found.userId !== userId) throw notFound();
      const updated = await certificates.setHidden(id, hidden);
      if (updated === null) throw notFound();
      await audit.append({
        at: now(),
        actorId: userId,
        action: "certificate.visibility",
        requestId: ctx.requestId,
        ipPrefix: ipPrefix(ctx.ip),
        outcome: "success",
        meta: { targetType: "certificate", targetId: id, detail: hidden ? "hidden" : "shown" },
      });
      return own(updated);
    },

    /** Public verification. Unknown, revoked and hidden ids are indistinguishable. */
    async verify(publicId: string): Promise<PublicCertificateDto> {
      const c = await certificates.findByPublicId(publicId);
      if (c === null || c.revokedAt !== undefined || c.hidden) throw neutral();
      return {
        valid: true,
        name: c.learnerName,
        course: c.courseTitle,
        issuedOn: c.issuedAt.toISOString().slice(0, 10),
        competencies: c.competencies,
      };
    },

    // ---- staff ----
    async list(query: {
      page: number;
      pageSize: number;
      status?: "valid" | "revoked" | undefined;
    }) {
      const page = await certificates.list(query);
      return {
        ...page,
        items: page.items.map((c): StaffCertificateDto => ({
          id: c.id,
          publicId: c.publicId,
          learnerName: c.learnerName,
          courseTitle: c.courseTitle,
          issuedAt: c.issuedAt.toISOString(),
          hidden: c.hidden,
          status: c.revokedAt === undefined ? "valid" : "revoked",
          ...(c.revokedAt === undefined ? {} : { revokedAt: c.revokedAt.toISOString() }),
          ...(c.revokeReason === undefined ? {} : { revokeReason: c.revokeReason }),
        })),
      };
    },

    async revoke(input: {
      id: string;
      reason: string;
      by: string;
      ctx: RequestContext;
    }): Promise<void> {
      const found = await certificates.findById(input.id);
      if (found === null) throw notFound();
      const at = now();
      if (found.revokedAt === undefined)
        await certificates.revoke(input.id, { by: input.by, at, reason: input.reason });
      await audit.append({
        at,
        actorId: input.by,
        action: "admin.certificate.revoke",
        requestId: input.ctx.requestId,
        ipPrefix: ipPrefix(input.ctx.ip),
        outcome: "success",
        meta: { targetType: "certificate", targetId: input.id },
      });
    },

    /** Learning data for the self-service export: the person's own certificates. */
    async exportFor(userId: string) {
      return (await certificates.listForUser(userId)).map((c) => ({
        course: c.courseTitle,
        issuedAt: c.issuedAt.toISOString(),
        verificationId: c.publicId,
        publicPageHidden: c.hidden,
        revoked: c.revokedAt !== undefined,
      }));
    },
  };
}

export type CertificatesService = ReturnType<typeof createCertificatesService>;
