import { randomUUID } from "node:crypto";
import { paginate } from "../core/page.js";
import type {
  QuizAttemptRepository,
  SubmissionRepository,
} from "../modules/assessments/assessments.repository.js";
import { AttemptConflictError } from "../modules/assessments/assessments.types.js";
import type {
  AssignmentSubmission,
  QuizAttempt,
} from "../modules/assessments/assessments.types.js";
import type {
  Certificate,
  CertificateRepository,
} from "../modules/certificates/certificates.types.js";
import type {
  InstructorAgreement,
  InstructorAgreementRepository,
} from "../modules/instructors/instructors.types.js";

/** In-memory fakes with the same contract as the Mongo repositories (unique attempt number and key included). */
export function memoryQuizAttempts(): QuizAttemptRepository & { all: QuizAttempt[] } {
  const all: QuizAttempt[] = [];
  const byAttempt = (a: QuizAttempt, b: QuizAttempt): number => a.attemptNumber - b.attemptNumber;
  return {
    all,
    listForLesson: (u, l) =>
      Promise.resolve(all.filter((a) => a.userId === u && a.lessonId === l).sort(byAttempt)),
    listForCourse: (u, c) =>
      Promise.resolve(all.filter((a) => a.userId === u && a.courseId === c).sort(byAttempt)),
    listForUser: (u) => Promise.resolve(all.filter((a) => a.userId === u)),
    create(input) {
      const same = all.find(
        (a) =>
          a.userId === input.userId &&
          a.lessonId === input.lessonId &&
          a.idempotencyKey === input.idempotencyKey,
      );
      if (same !== undefined) return Promise.resolve({ attempt: same, replayed: true });
      if (
        all.some(
          (a) =>
            a.userId === input.userId &&
            a.lessonId === input.lessonId &&
            a.attemptNumber === input.attemptNumber,
        )
      )
        return Promise.reject(new AttemptConflictError());
      const attempt: QuizAttempt = { ...input, id: randomUUID() };
      all.push(attempt);
      return Promise.resolve({ attempt, replayed: false });
    },
    removeAllForUser(u) {
      const keep = all.filter((a) => a.userId !== u);
      const removed = all.length - keep.length;
      all.splice(0, all.length, ...keep);
      return Promise.resolve(removed);
    },
  };
}

export function memorySubmissions(): SubmissionRepository & { all: AssignmentSubmission[] } {
  const all: AssignmentSubmission[] = [];
  return {
    all,
    find: (u, l) => Promise.resolve(all.find((s) => s.userId === u && s.lessonId === l) ?? null),
    findById: (id) => Promise.resolve(all.find((s) => s.id === id) ?? null),
    listForCourse: (u, c) => Promise.resolve(all.filter((s) => s.userId === u && s.courseId === c)),
    listForUser: (u) => Promise.resolve(all.filter((s) => s.userId === u)),
    save({ userId, courseId, lessonId, text, link, now }) {
      const existing = all.find((s) => s.userId === userId && s.lessonId === lessonId);
      if (existing?.status === "accepted") return Promise.resolve(null);
      if (existing === undefined) {
        const created: AssignmentSubmission = {
          id: randomUUID(),
          userId,
          courseId,
          lessonId,
          text,
          link,
          status: "submitted",
          revision: 1,
          submittedAt: now,
          updatedAt: now,
        };
        all.push(created);
        return Promise.resolve(created);
      }
      Object.assign(existing, {
        text,
        link,
        status: "submitted",
        feedback: undefined,
        reviewedBy: undefined,
        reviewedAt: undefined,
        revision: existing.revision + 1,
        submittedAt: now,
        updatedAt: now,
      });
      return Promise.resolve(existing);
    },
    review(id, { status, feedback, by, at }) {
      const s = all.find((x) => x.id === id);
      if (s === undefined) return Promise.resolve(null);
      Object.assign(s, { status, feedback, reviewedBy: by, reviewedAt: at, updatedAt: at });
      return Promise.resolve(s);
    },
    listQueue({ courseIds, status, page, pageSize }) {
      const rows = all
        .filter(
          (s) =>
            (courseIds === undefined || courseIds.includes(s.courseId)) &&
            (status === undefined || s.status === status),
        )
        .sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime());
      return Promise.resolve(paginate(rows, { page, pageSize }));
    },
    removeAllForUser(u) {
      const keep = all.filter((s) => s.userId !== u);
      const removed = all.length - keep.length;
      all.splice(0, all.length, ...keep);
      return Promise.resolve(removed);
    },
  };
}

export function memoryAgreements(): InstructorAgreementRepository & {
  all: InstructorAgreement[];
} {
  const all: InstructorAgreement[] = [];
  return {
    all,
    listForUser: (u) =>
      Promise.resolve(
        all
          .filter((a) => a.userId === u)
          .sort((a, b) => b.acceptedAt.getTime() - a.acceptedAt.getTime()),
      ),
    hasVersion: (u, v) => Promise.resolve(all.some((a) => a.userId === u && a.version === v)),
    record({ userId, version, acceptedAt, recordedBy, note, now }) {
      const existing = all.find((a) => a.userId === userId && a.version === version);
      if (existing !== undefined) return Promise.resolve(existing);
      const created: InstructorAgreement = {
        id: randomUUID(),
        userId,
        version,
        acceptedAt,
        recordedBy,
        note,
        createdAt: now,
      };
      all.push(created);
      return Promise.resolve(created);
    },
    withVersion: (ids, v) =>
      Promise.resolve(
        new Set(all.filter((a) => a.version === v && ids.includes(a.userId)).map((a) => a.userId)),
      ),
    removeAllForUser(u) {
      const keep = all.filter((a) => a.userId !== u);
      const removed = all.length - keep.length;
      all.splice(0, all.length, ...keep);
      return Promise.resolve(removed);
    },
  };
}

export function memoryCertificates(): CertificateRepository & { all: Certificate[] } {
  const all: Certificate[] = [];
  return {
    all,
    create(input) {
      const existing = all.find((c) => c.userId === input.userId && c.courseId === input.courseId);
      if (existing !== undefined) return Promise.resolve(existing);
      const created: Certificate = { ...input, id: randomUUID(), hidden: false };
      all.push(created);
      return Promise.resolve(created);
    },
    findById: (id) => Promise.resolve(all.find((c) => c.id === id) ?? null),
    findByPublicId: (p) => Promise.resolve(all.find((c) => c.publicId === p) ?? null),
    findForUserCourse: (u, c) =>
      Promise.resolve(all.find((x) => x.userId === u && x.courseId === c) ?? null),
    listForUser: (u) =>
      Promise.resolve(
        all
          .filter((c) => c.userId === u)
          .sort((a, b) => b.issuedAt.getTime() - a.issuedAt.getTime()),
      ),
    setHidden(id, hidden) {
      const c = all.find((x) => x.id === id);
      if (c === undefined) return Promise.resolve(null);
      c.hidden = hidden;
      return Promise.resolve(c);
    },
    revoke(id, { by, at, reason }) {
      const c = all.find((x) => x.id === id);
      if (c === undefined) return Promise.resolve(null);
      Object.assign(c, { revokedAt: at, revokedBy: by, revokeReason: reason });
      return Promise.resolve(c);
    },
    list({ status, page, pageSize }) {
      const rows = all
        .filter(
          (c) =>
            status === undefined ||
            (status === "valid" ? c.revokedAt === undefined : c.revokedAt !== undefined),
        )
        .sort((a, b) => b.issuedAt.getTime() - a.issuedAt.getTime());
      return Promise.resolve(paginate(rows, { page, pageSize }));
    },
    removeAllForUser(u) {
      const keep = all.filter((c) => c.userId !== u);
      const removed = all.length - keep.length;
      all.splice(0, all.length, ...keep);
      return Promise.resolve(removed);
    },
  };
}
