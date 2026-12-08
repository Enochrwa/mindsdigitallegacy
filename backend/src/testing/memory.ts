import type { AvatarRepository, StoredAvatar } from "../modules/users/avatar.js";
import { randomUUID } from "node:crypto";
import { paginate } from "../core/page.js";
import type { AuditEvent, AuditLog } from "../modules/audit/audit.js";
import type { AuthTokenRepository, TokenPurpose } from "../modules/auth/authTokens.js";
import type { Mailer } from "../modules/auth/mailer.js";
import type { NewSession, Session, SessionRepository } from "../modules/sessions/sessions.types.js";
import type { UserRepository } from "../modules/users/users.repository.js";
import {
  DuplicateEmailError,
  DuplicateUsernameError,
  withProfileDefaults,
} from "../modules/users/users.types.js";
import type { ConsentType, NewUser, User } from "../modules/users/users.types.js";
import type {
  CatalogueRepository,
  EnrolmentRepository,
  ProgressRepository,
} from "../modules/courses/courses.repository.js";
import type { PreparedContent } from "../modules/courses/content.validate.js";
import type {
  Category,
  Course,
  Enrolment,
  Lesson,
  LessonProgress,
  Section,
} from "../modules/courses/courses.types.js";

/** In-memory fakes for HTTP tests. Behaviour mirrors the Mongo repositories' contracts. */

export function memoryUsers(): UserRepository & { all: Map<string, User> } {
  const all = new Map<string, User>();
  const get = (id: string): User => {
    const user = all.get(id);
    if (user === undefined) throw new Error("no such user");
    return user;
  };
  return {
    all,
    create(input: NewUser) {
      if ([...all.values()].some((u) => u.email === input.email)) {
        return Promise.reject(new DuplicateEmailError());
      }
      if (
        input.username !== undefined &&
        [...all.values()].some((u) => u.username === input.username)
      ) {
        return Promise.reject(new DuplicateUsernameError());
      }
      const user: User = {
        ...withProfileDefaults(input),
        id: randomUUID(),
        createdAt: new Date(),
        failedLogins: 0,
      };
      all.set(user.id, user);
      return Promise.resolve(user);
    },
    findByUsername: (username) =>
      Promise.resolve([...all.values()].find((u) => u.username === username) ?? null),
    updateProfile(id, update) {
      const user = get(id);
      if (
        update.username !== undefined &&
        [...all.values()].some((u) => u.id !== id && u.username === update.username)
      ) {
        return Promise.reject(new DuplicateUsernameError());
      }
      const target = user as unknown as Record<string, unknown>;
      for (const [key, value] of Object.entries(update)) {
        if (value === null) target[key] = undefined;
        else target[key] = value;
      }
      return Promise.resolve(user);
    },
    setPrivacy(id, privacy) {
      get(id).privacy = privacy;
      return Promise.resolve();
    },
    setNotifications(id, notifications) {
      get(id).notifications = notifications;
      return Promise.resolve();
    },
    setAvatar(id, avatar) {
      get(id).avatar = avatar;
      return Promise.resolve();
    },
    setDeactivated(id, at) {
      get(id).deactivatedAt = at;
      return Promise.resolve();
    },
    setPendingEmail(id, pending) {
      get(id).pendingEmail = pending;
      return Promise.resolve();
    },
    applyPendingEmail(tokenHash, now) {
      const user = [...all.values()].find(
        (u) =>
          u.pendingEmail?.tokenHash === tokenHash &&
          u.pendingEmail.expiresAt > now &&
          u.deletedAt === undefined,
      );
      const pending = user?.pendingEmail;
      if (user === undefined || pending === undefined) return Promise.resolve(null);
      if ([...all.values()].some((u) => u.id !== user.id && u.email === pending.email)) {
        return Promise.reject(new DuplicateEmailError());
      }
      const previousEmail = user.email;
      user.email = pending.email;
      user.emailVerifiedAt = now;
      user.pendingEmail = undefined;
      return Promise.resolve({ user, previousEmail });
    },
    searchProfiles(query, limit) {
      const needle = query.trim().toLowerCase();
      if (needle === "") return Promise.resolve([]);
      return Promise.resolve(
        [...all.values()]
          .filter(
            (u) =>
              u.username !== undefined &&
              u.deletedAt === undefined &&
              u.suspendedAt === undefined &&
              u.deactivatedAt === undefined &&
              u.emailVerifiedAt !== undefined &&
              u.privacy.discoverable &&
              u.privacy.visibility !== "private" &&
              (u.username.startsWith(needle) || u.displayName.toLowerCase().includes(needle)),
          )
          .sort((a, b) => (a.username ?? "").localeCompare(b.username ?? ""))
          .slice(0, limit),
      );
    },
    findByEmail: (email) =>
      Promise.resolve([...all.values()].find((u) => u.email === email) ?? null),
    findById: (id) => Promise.resolve(all.get(id) ?? null),
    markEmailVerified(id, at) {
      get(id).emailVerifiedAt = at;
      return Promise.resolve();
    },
    recordGuardianConsent(id, at, method) {
      const user = get(id);
      if (user.guardian) user.guardian = { ...user.guardian, consentAt: at, method };
      return Promise.resolve();
    },
    setPasswordHash(id, hash) {
      get(id).passwordHash = hash;
      return Promise.resolve();
    },
    incrementFailedLogins(id) {
      const user = get(id);
      user.failedLogins += 1;
      return Promise.resolve(user.failedLogins);
    },
    lockUntil(id, until) {
      get(id).lockedUntil = until;
      return Promise.resolve();
    },
    clearLoginState(id) {
      const user = get(id);
      user.failedLogins = 0;
      user.lockedUntil = undefined;
      return Promise.resolve();
    },
    setConsent(id, type: ConsentType, noticeVersion, at, granted) {
      const user = get(id);
      if (granted) user.consents.push({ type, noticeVersion, at });
      else
        for (const c of user.consents)
          if (c.type === type && c.withdrawnAt === undefined) c.withdrawnAt = at;
      return Promise.resolve();
    },
    softDelete(id, at) {
      get(id).deletedAt = at;
      return Promise.resolve();
    },
    list({ q, role, status, page, pageSize }) {
      const needle = q?.trim().toLowerCase() ?? "";
      const rows = [...all.values()]
        .filter((u) => {
          if (role !== undefined && !u.roles.includes(role)) return false;
          if (
            needle !== "" &&
            !u.email.startsWith(needle) &&
            !u.displayName.toLowerCase().includes(needle)
          )
            return false;
          const state = u.deletedAt
            ? "deleted"
            : u.suspendedAt
              ? "suspended"
              : u.emailVerifiedAt
                ? "active"
                : "unverified";
          return status === undefined || state === status;
        })
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return Promise.resolve(paginate(rows, { page, pageSize }));
    },
    setRoles(id, roles) {
      get(id).roles = roles;
      return Promise.resolve();
    },
    setSuspended(id, at, reason) {
      const user = get(id);
      user.suspendedAt = at;
      user.suspendedReason = at === undefined ? undefined : reason;
      return Promise.resolve();
    },
    setTotp(id, totp) {
      get(id).totp = totp;
      return Promise.resolve();
    },
    advanceTotpStep(id, step) {
      const totp = get(id).totp;
      if (totp?.enabledAt === undefined) return Promise.resolve(false);
      if (totp.lastStep !== undefined && totp.lastStep >= step) return Promise.resolve(false);
      totp.lastStep = step;
      return Promise.resolve(true);
    },
    consumeRecoveryHash(id, hash) {
      const totp = get(id).totp;
      if (totp === undefined || !totp.recoveryHashes.includes(hash)) return Promise.resolve(false);
      totp.recoveryHashes = totp.recoveryHashes.filter((h) => h !== hash);
      return Promise.resolve(true);
    },
    countWithRole: (role) =>
      Promise.resolve(
        [...all.values()].filter((u) => u.roles.includes(role) && !u.deletedAt).length,
      ),
    signupsByDay(since) {
      const m = new Map<string, number>();
      for (const u of all.values())
        if (u.createdAt >= since) {
          const d = u.createdAt.toISOString().slice(0, 10);
          m.set(d, (m.get(d) ?? 0) + 1);
        }
      return Promise.resolve([...m].sort().map(([day, count]) => ({ day, count })));
    },
    countAll() {
      const live = [...all.values()].filter((u) => !u.deletedAt);
      return Promise.resolve({
        total: live.length,
        verified: live.filter((u) => u.emailVerifiedAt).length,
        suspended: live.filter((u) => u.suspendedAt).length,
      });
    },
  };
}

export function memorySessions(): SessionRepository & { all: Map<string, Session> } {
  const all = new Map<string, Session>();
  return {
    all,
    create(input: NewSession) {
      const session: Session = { ...input, id: randomUUID() };
      all.set(session.id, session);
      return Promise.resolve(session);
    },
    findByTokenHash: (hash) =>
      Promise.resolve([...all.values()].find((s) => s.tokenHash === hash) ?? null),
    markRotated(id, at) {
      const s = all.get(id);
      if (s) s.rotatedAt = at;
      return Promise.resolve();
    },
    touch(id, lastUsedAt, expiresAt) {
      const s = all.get(id);
      if (s) Object.assign(s, { lastUsedAt, expiresAt });
      return Promise.resolve();
    },
    setMfaVerified(family, at) {
      for (const s of all.values()) if (s.family === family) s.mfaVerifiedAt = at;
      return Promise.resolve();
    },
    setReauth(family, at) {
      for (const s of all.values()) if (s.family === family) s.reauthAt = at;
      return Promise.resolve();
    },
    listActiveForUser(userId, now) {
      return Promise.resolve(
        [...all.values()]
          .filter(
            (s) =>
              s.userId === userId &&
              s.rotatedAt === undefined &&
              s.expiresAt > now &&
              s.absoluteExpiresAt > now,
          )
          .sort((a, b) => b.lastUsedAt.getTime() - a.lastUsedAt.getTime()),
      );
    },
    revokeFamily(family) {
      for (const [id, s] of all) if (s.family === family) all.delete(id);
      return Promise.resolve();
    },
    revokeAllForUser(userId, exceptFamily) {
      for (const [id, s] of all)
        if (s.userId === userId && s.family !== exceptFamily) all.delete(id);
      return Promise.resolve();
    },
  };
}

export function memoryAuthTokens(): AuthTokenRepository {
  const rows: {
    userId: string;
    purpose: TokenPurpose;
    tokenHash: string;
    expiresAt: Date;
    usedAt?: Date;
  }[] = [];
  const find = (purpose: TokenPurpose, tokenHash: string, now: Date) =>
    rows.find(
      (r) =>
        r.purpose === purpose &&
        r.tokenHash === tokenHash &&
        r.usedAt === undefined &&
        r.expiresAt > now,
    );
  return {
    create(input) {
      rows.push({ ...input });
      return Promise.resolve();
    },
    peek: (purpose, hash, now) => Promise.resolve(find(purpose, hash, now)?.userId ?? null),
    consume(purpose, hash, now) {
      const row = find(purpose, hash, now);
      if (row === undefined) return Promise.resolve(null);
      row.usedAt = now;
      return Promise.resolve(row.userId);
    },
  };
}

export function memoryAudit(): AuditLog & { events: AuditEvent[] } {
  const events: AuditEvent[] = [];
  return {
    events,
    append(event) {
      events.push(event);
      return Promise.resolve();
    },
    list({ action, actions, actorId, targetId, outcome, from, to, page, pageSize }) {
      const rows = events
        .map((e, i) => ({ ...e, id: String(i) }))
        .filter(
          (e) =>
            (actions === undefined || actions.includes(e.action)) &&
            (action === undefined ||
              (action.endsWith("*")
                ? e.action.startsWith(action.slice(0, -1))
                : e.action === action)) &&
            (actorId === undefined || e.actorId === actorId) &&
            (targetId === undefined || e.meta?.targetId === targetId) &&
            (outcome === undefined || e.outcome === outcome) &&
            (from === undefined || e.at >= from) &&
            (to === undefined || e.at <= to),
        )
        .reverse();
      return Promise.resolve(paginate(rows, { page, pageSize }));
    },
  };
}

export interface SentMail {
  kind:
    | "verify"
    | "reset"
    | "guardian"
    | "existing"
    | "internship"
    | "code"
    | "twostep"
    | "alert"
    | "ops_alert"
    | "reminder"
    | "email_change"
    | "pilot_invite"
    | "delivery"
    | "security";
  /** For operations alerts: which rule. */
  detail?: string;
  /** For sign-in codes: the code that was sent. */
  code?: string;
  /** For internship mails: which update was sent. */
  update?: string;
  /** For delivery mails (Sprint 9): the site path in the link, the staff-entered title, and the kind. */
  path?: string;
  subject?: string;
  to: string;
  token?: string;
}

export function memoryMailer(): Mailer & { sent: SentMail[] } {
  const sent: SentMail[] = [];
  return {
    sent,
    sendVerification(to, token) {
      sent.push({ kind: "verify", to, token });
      return Promise.resolve();
    },
    sendPasswordReset(to, token) {
      sent.push({ kind: "reset", to, token });
      return Promise.resolve();
    },
    sendGuardianConsent(to, _name, token) {
      sent.push({ kind: "guardian", to, token });
      return Promise.resolve();
    },
    sendSignInCode(to, _name, code) {
      sent.push({ kind: "code", to, code });
      return Promise.resolve();
    },
    sendPilotInvite(to, _name, code) {
      sent.push({ kind: "pilot_invite", to, code });
      return Promise.resolve();
    },
    sendDelivery(to, _name, kind, opts) {
      sent.push({
        kind: "delivery",
        to,
        update: kind,
        ...(opts?.path === undefined ? {} : { path: opts.path }),
        ...(opts?.subject === undefined ? {} : { subject: opts.subject }),
      });
      return Promise.resolve();
    },
    sendTwoStepCode(to, _name, code) {
      sent.push({ kind: "twostep", to, code });
      return Promise.resolve();
    },
    sendOpsAlert(to, rule) {
      sent.push({ kind: "ops_alert", to, detail: rule });
      return Promise.resolve();
    },
    sendExistingAccountNotice(to) {
      sent.push({ kind: "existing", to });
      return Promise.resolve();
    },
    sendEmailChangeVerification(to, token) {
      sent.push({ kind: "email_change", to, token });
      return Promise.resolve();
    },
    sendSecurityNotice(to, _name, kind, detail) {
      sent.push({
        kind: "security",
        to,
        update: kind,
        ...(detail === undefined ? {} : { code: detail }),
      });
      return Promise.resolve();
    },
    sendInternshipAlert(to, _name, title, slug) {
      sent.push({ kind: "alert", to, update: `${title}|${slug}` });
      return Promise.resolve();
    },
    sendInternshipReminder(to, _name, title, slug, days, kind) {
      sent.push({ kind: "reminder", to, update: `${kind}|${title}|${slug}|${String(days)}` });
      return Promise.resolve();
    },
    sendInternshipUpdate(to, _name, _title, update) {
      sent.push({ kind: "internship", to, update });
      return Promise.resolve();
    },
  };
}

/* ---------- Academy ---------- */

export interface CatalogueData {
  categories: Category[];
  courses: Course[];
  sections: Section[];
  lessons: Lesson[];
}

/** Turns validated content into plain records with generated ids, the same shape the Mongo repositories return. */
export function buildCatalogueData(
  prepared: PreparedContent,
  now: Date = new Date(),
): CatalogueData {
  const data: CatalogueData = { categories: [], courses: [], sections: [], lessons: [] };
  const categoryId = new Map<string, string>();
  for (const c of prepared.categories) {
    const id = `cat-${c.slug}`;
    categoryId.set(c.slug, id);
    data.categories.push({
      id,
      slug: c.slug,
      name: c.name,
      description: c.description,
      order: c.order,
      visible: c.visible,
    });
  }
  const courseId = new Map(
    prepared.courses.map((c) => [c.content.slug, `course-${c.content.slug}`]),
  );
  for (const course of prepared.courses) {
    const c = course.content;
    const id = courseId.get(c.slug) as string;
    data.courses.push({
      id,
      slug: c.slug,
      categoryId: categoryId.get(c.categorySlug) as string,
      title: c.title,
      summary: c.summary,
      description: c.description,
      level: c.level,
      language: c.language,
      status: c.status,
      order: c.order,
      tags: c.tags,
      outcomes: c.outcomes,
      audience: c.audience,
      prerequisiteIds: c.prerequisites.map((p) => courseId.get(p) as string),
      instructors: c.instructors,
      unlockPolicy: c.unlockPolicy,
      stats: course.stats,
      contentVersion: 1,
      source: "file",
      publishedAt: c.status === "published" ? now : undefined,
      archivedAt: undefined,
      createdAt: now,
      updatedAt: now,
    });
    for (const section of course.sections) {
      const sectionId = `${id}-s${section.order}`;
      data.sections.push({
        id: sectionId,
        courseId: id,
        order: section.order,
        title: section.title,
        summary: section.summary,
      });
      for (const l of section.lessons) {
        data.lessons.push({
          id: `${id}-${l.slug}`,
          courseId: id,
          sectionId,
          order: l.order,
          slug: l.slug,
          title: l.title,
          summary: l.summary,
          kind: l.kind,
          status: l.status,
          required: l.required,
          isPreview: l.isPreview,
          video: l.video,
          body: l.body,
          quiz: l.quiz,
          assignment: l.assignment,
          competencies: l.competencies,
          transcript: l.transcript,
          resources: l.resources,
          createdAt: now,
          updatedAt: now,
        });
      }
    }
  }
  return data;
}

export function memoryCatalogue(
  data: CatalogueData,
): CatalogueRepository & { data: CatalogueData } {
  const byOrder = <T extends { order: number }>(a: T, b: T): number => a.order - b.order;
  return {
    data,
    listVisibleCategories: () =>
      Promise.resolve(data.categories.filter((c) => c.visible).sort(byOrder)),
    listPublishedCourses(filter) {
      const category =
        filter.categorySlug === undefined
          ? undefined
          : data.categories.find((c) => c.slug === filter.categorySlug && c.visible);
      if (filter.categorySlug !== undefined && category === undefined) return Promise.resolve([]);
      return Promise.resolve(
        data.courses
          .filter((c) => c.status === "published")
          .filter((c) => category === undefined || c.categoryId === category.id)
          .filter((c) => filter.level === undefined || c.level === filter.level)
          .filter((c) => filter.language === undefined || c.language === filter.language)
          .filter((c) => filter.tag === undefined || c.tags.includes(filter.tag))
          .sort((a, b) => a.order - b.order || a.slug.localeCompare(b.slug)),
      );
    },
    findCourseBySlug: (slug) =>
      Promise.resolve(data.courses.find((c) => c.slug === slug && c.status !== "draft") ?? null),
    findCoursesByIds: (ids) => Promise.resolve(data.courses.filter((c) => ids.includes(c.id))),
    findCategoriesByIds: (ids) =>
      Promise.resolve(data.categories.filter((c) => ids.includes(c.id))),
    listSections: (courseId) =>
      Promise.resolve(data.sections.filter((s) => s.courseId === courseId).sort(byOrder)),
    listPublishedLessons: (courseId) =>
      Promise.resolve(
        data.lessons
          .filter((l) => l.courseId === courseId && l.status === "published")
          .sort(byOrder),
      ),
  };
}

export function memoryEnrolments(): EnrolmentRepository & { all: Map<string, Enrolment> } {
  const all = new Map<string, Enrolment>();
  const key = (u: string, c: string): string => `${u}|${c}`;
  const byId = (id: string): Enrolment => {
    const e = [...all.values()].find((x) => x.id === id);
    if (e === undefined) throw new Error("no such enrolment");
    return e;
  };
  return {
    all,
    find: (u, c) => Promise.resolve(all.get(key(u, c)) ?? null),
    listForUser: (u) =>
      Promise.resolve(
        [...all.values()]
          .filter((e) => e.userId === u)
          .sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime()),
      ),
    enrol({ userId, courseId, access, now }) {
      const existing = all.get(key(userId, courseId));
      if (existing !== undefined) {
        if (existing.status === "withdrawn")
          Object.assign(existing, {
            status: "active",
            withdrawnAt: undefined,
            lastActivityAt: now,
          });
        return Promise.resolve(existing);
      }
      const created: Enrolment = {
        id: randomUUID(),
        userId,
        courseId,
        status: "active",
        access,
        enrolledAt: now,
        lastActivityAt: now,
      };
      all.set(key(userId, courseId), created);
      return Promise.resolve(created);
    },
    withdraw(id, at) {
      Object.assign(byId(id), { status: "withdrawn", withdrawnAt: at });
      return Promise.resolve();
    },
    recordActivity(id, lessonId, at) {
      Object.assign(byId(id), { lastLessonId: lessonId, lastActivityAt: at });
      return Promise.resolve();
    },
    setCompleted(id, completedAt, competencies) {
      const e = byId(id);
      if (completedAt === undefined) {
        if (e.status === "completed")
          Object.assign(e, { status: "active", completedAt: undefined, competencies: undefined });
      } else if (e.status === "active")
        Object.assign(e, { status: "completed", completedAt, competencies: competencies ?? [] });
      return Promise.resolve();
    },
    lock(id) {
      byId(id).access = { state: "locked" };
      return Promise.resolve();
    },
    list({ courseId, userId, status, accessState, page, pageSize }) {
      const rows = [...all.values()]
        .filter(
          (e) =>
            (!courseId || e.courseId === courseId) &&
            (!userId || e.userId === userId) &&
            (!status || e.status === status) &&
            (!accessState || e.access.state === accessState),
        )
        .sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime());
      return Promise.resolve(paginate(rows, { page, pageSize }));
    },
    statsByCourse() {
      const out: Record<
        string,
        { active: number; completed: number; withdrawn: number; locked: number }
      > = {};
      for (const e of all.values()) {
        const b = (out[e.courseId] ??= { active: 0, completed: 0, withdrawn: 0, locked: 0 });
        b[e.status] += 1;
        if (e.access.state === "locked" && e.status !== "withdrawn") b.locked += 1;
      }
      return Promise.resolve(out);
    },
    enrolmentsByDay(since) {
      const counts = new Map<string, number>();
      for (const e of all.values())
        if (e.enrolledAt >= since) {
          const d = e.enrolledAt.toISOString().slice(0, 10);
          counts.set(d, (counts.get(d) ?? 0) + 1);
        }
      return Promise.resolve([...counts].sort().map(([day, count]) => ({ day, count })));
    },
    unlock(id, via, at) {
      byId(id).access = { state: "unlocked", via, unlockedAt: at };
      return Promise.resolve();
    },
  };
}

export function memoryProgress(): ProgressRepository & { all: LessonProgress[] } {
  const all: LessonProgress[] = [];
  return {
    all,
    find: (u, l) => Promise.resolve(all.find((p) => p.userId === u && p.lessonId === l) ?? null),
    listForCourse: (u, c) => Promise.resolve(all.filter((p) => p.userId === u && p.courseId === c)),
    listForUser: (u) => Promise.resolve(all.filter((p) => p.userId === u)),
    startedByCourse() {
      const seen = new Map<string, Set<string>>();
      for (const p of all) {
        const users = seen.get(p.courseId) ?? new Set<string>();
        users.add(p.userId);
        seen.set(p.courseId, users);
      }
      return Promise.resolve(Object.fromEntries([...seen].map(([c, u]) => [c, u.size])));
    },
    save({ userId, courseId, lessonId, completed, positionSec, now }) {
      let row = all.find((p) => p.userId === userId && p.lessonId === lessonId);
      if (row === undefined) {
        row = {
          id: randomUUID(),
          userId,
          courseId,
          lessonId,
          status: "in_progress",
          firstStartedAt: now,
          lastActivityAt: now,
        };
        all.push(row);
      }
      row.lastActivityAt = now;
      if (positionSec !== undefined) row.positionSec = positionSec;
      if (completed === true) {
        row.status = "completed";
        row.completedAt ??= now;
      } else if (completed === false) {
        row.status = "in_progress";
        row.completedAt = undefined;
      }
      return Promise.resolve(row);
    },
  };
}

export function memoryAvatars(): AvatarRepository & { all: Map<string, StoredAvatar> } {
  const all = new Map<string, StoredAvatar>();
  return {
    all,
    put(userId, avatar) {
      all.set(userId, avatar);
      return Promise.resolve();
    },
    get: (userId) => Promise.resolve(all.get(userId) ?? null),
    remove(userId) {
      all.delete(userId);
      return Promise.resolve();
    },
  };
}
