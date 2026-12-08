import { AppError, notFound } from "../../core/errors.js";
import { generateToken, hashToken } from "../../core/security/tokens.js";
import type { AccessService } from "../access/access.service.js";
import type { EntitlementRepository } from "../access/access.types.js";
import type { QuizAttemptRepository } from "../assessments/assessments.repository.js";
import type { AuditLog } from "../audit/audit.js";
import type { Mailer } from "../auth/mailer.js";
import type { CertificateRepository } from "../certificates/certificates.types.js";
import type { CatalogueRepository, EnrolmentRepository } from "../courses/courses.repository.js";
import type { Course } from "../courses/courses.types.js";
import type { UserRepository } from "../users/users.repository.js";
import type { User } from "../users/users.types.js";
import { buildReport, normaliseEmail } from "./organisations.rules.js";
import type { MemberLearning, OrganisationReport } from "./organisations.rules.js";
import type {
  Membership,
  MembershipRepository,
  Organisation,
  OrganisationRepository,
} from "./organisations.types.js";

export interface OrganisationsDeps {
  organisations: OrganisationRepository;
  members: MembershipRepository;
  users: UserRepository;
  mailer: Mailer;
  audit: AuditLog;
  access: AccessService;
  entitlements: EntitlementRepository;
  catalogue: CatalogueRepository;
  enrolments: EnrolmentRepository;
  quizAttempts: QuizAttemptRepository;
  certificates: CertificateRepository;
  inviteDays: number;
  now: () => Date;
}

export const MAX_INVITES_PER_REQUEST = 200;
const MAX_MANAGERS = 10;

const bad = (message: string, code = "VALIDATION_ERROR"): AppError =>
  new AppError(400, code, message);

export type OrganisationService = ReturnType<typeof createOrganisationService>;

export function createOrganisationService(deps: OrganisationsDeps) {
  const { organisations, members, users, mailer, audit, access, entitlements, catalogue } = deps;

  const system = (
    action: "organisation.join" | "organisation.sharing" | "organisation.leave",
    actorId: string,
    organisationId: string,
    detail?: string,
  ) =>
    audit.append({
      at: deps.now(),
      actorId,
      action,
      requestId: "user",
      ipPrefix: "user",
      outcome: "success",
      meta: {
        targetType: "organisation",
        targetId: organisationId,
        ...(detail === undefined ? {} : { detail }),
      },
    });

  async function mustFind(id: string): Promise<Organisation> {
    const org = await organisations.findById(id);
    if (org === null) throw notFound();
    return org;
  }

  async function coursesOf(slugs: readonly string[]): Promise<Course[]> {
    const found: Course[] = [];
    for (const slug of slugs) {
      const course = await catalogue.findCourseBySlug(slug);
      if (course === null || course.status !== "published")
        throw bad(`There is no published course "${slug}".`, "UNKNOWN_COURSE");
      found.push(course);
    }
    return found;
  }

  const expiry = (): Date => new Date(deps.now().getTime() + deps.inviteDays * 24 * 3600_000);

  async function sendInvite(
    org: Organisation,
    m: { email: string; name?: string | undefined },
    token: string,
  ) {
    await mailer.sendDelivery(m.email, m.name ?? "there", "organisation_invite", {
      subject: org.name,
      path: `/organisation/invite/${token}`,
    });
  }

  async function revokeGrants(userId: string, organisationId: string, by: string): Promise<void> {
    const at = deps.now();
    for (const e of await entitlements.listForUser(userId))
      if (e.via === "organisation" && e.sourceId === organisationId && e.revokedAt === undefined)
        await entitlements.revoke(e.id, at, by);
    await access.apply(userId);
  }

  async function enrolInto(org: Organisation, userId: string): Promise<void> {
    const now = deps.now();
    for (const course of await coursesOf(org.courseSlugs)) {
      await deps.enrolments.enrol({
        userId,
        courseId: course.id,
        access: { state: "unlocked", unlockedAt: now, via: "organisation" },
        now,
      });
      await access.grant(userId, { type: "course", courseId: course.id }, "organisation", {
        sourceId: org.id,
        note: org.name,
      });
    }
  }

  async function learningOf(userId: string, courses: Course[]): Promise<MemberLearning | null> {
    const user = await users.findById(userId);
    if (user === null || user.deletedAt !== undefined) return null;
    const enrolments = await deps.enrolments.listForUser(userId);
    const certs = await deps.certificates.listForUser(userId);
    const rows: MemberLearning["courses"] = [];
    for (const course of courses) {
      const e = enrolments.find((x) => x.courseId === course.id);
      if (e === undefined) continue;
      const lessons = await catalogue.listPublishedLessons(course.id);
      const attempts = await deps.quizAttempts.listForCourse(userId, course.id);
      const quizzes = [...new Set(attempts.map((a) => a.lessonId))].map((lessonId) => {
        const mine = attempts.filter((a) => a.lessonId === lessonId);
        return {
          lessonTitle: lessons.find((l) => l.id === lessonId)?.title ?? "Quiz",
          bestPercent: Math.max(...mine.map((a) => a.scorePercent)),
          passed: mine.some((a) => a.passed),
          attempts: mine.length,
        };
      });
      rows.push({
        slug: course.slug,
        title: course.title,
        status:
          e.status === "completed"
            ? "completed"
            : e.status === "withdrawn"
              ? "withdrawn"
              : "active",
        completedAt: e.completedAt?.toISOString(),
        quizzes,
      });
    }
    return {
      userId,
      displayName: user.displayName,
      courses: rows,
      certificates: certs
        .filter((c) => courses.some((x) => x.id === c.courseId))
        .map((c) => ({
          courseTitle: c.courseTitle,
          issuedAt: c.issuedAt.toISOString(),
          valid: c.revokedAt === undefined,
        })),
    };
  }

  async function report(org: Organisation): Promise<OrganisationReport> {
    const courses = await coursesOf(org.courseSlugs).catch(() => [] as Course[]);
    const memberships = await members.listForOrganisation(org.id);
    // Only members who shared are looked up at all: data about anyone else is never even read.
    const learning = new Map<string, MemberLearning>();
    for (const m of memberships) {
      if (m.status !== "joined" || m.shareProgress !== true || m.userId === undefined) continue;
      const data = await learningOf(m.userId, courses);
      if (data !== null) learning.set(m.userId, data);
    }
    return buildReport({
      organisation: org,
      courseTitles: courses.map((c) => ({ slug: c.slug, title: c.title })),
      memberships,
      learning,
      now: deps.now(),
    });
  }

  return {
    /* ----- Staff ----- */

    async list(): Promise<Organisation[]> {
      return organisations.list();
    },

    async get(id: string) {
      const org = await mustFind(id);
      const memberships = await members.listForOrganisation(id);
      const managers = (await Promise.all(org.managerIds.map((m) => users.findById(m)))).filter(
        (u): u is User => u !== null,
      );
      return { organisation: org, memberships, managers };
    },

    async create(
      input: { name: string; contactName: string; contactEmail: string; courseSlugs: string[] },
      actorId: string,
    ): Promise<Organisation> {
      await coursesOf(input.courseSlugs);
      return organisations.create({ ...input, createdBy: actorId }, deps.now());
    },

    async update(
      id: string,
      patch: Partial<
        Pick<Organisation, "name" | "contactName" | "contactEmail" | "courseSlugs" | "status">
      >,
    ): Promise<Organisation> {
      if (patch.courseSlugs !== undefined) await coursesOf(patch.courseSlugs);
      const updated = await organisations.update(id, patch, deps.now());
      if (updated === null) throw notFound();
      return updated;
    },

    /** Gives a signed-in, verified user the right to read this organisation's report. */
    async addManager(id: string, email: string): Promise<Organisation> {
      const org = await mustFind(id);
      const user = await users.findByEmail(normaliseEmail(email));
      if (
        user?.emailVerifiedAt === undefined ||
        user.suspendedAt !== undefined ||
        user.deletedAt !== undefined
      )
        throw bad("There is no verified account with that email address.", "NO_SUCH_ACCOUNT");
      if (org.managerIds.includes(user.id)) return org;
      if (org.managerIds.length >= MAX_MANAGERS)
        throw bad("Too many managers.", "TOO_MANY_MANAGERS");
      const updated = await organisations.update(
        id,
        { managerIds: [...org.managerIds, user.id] },
        deps.now(),
      );
      if (updated === null) throw notFound();
      return updated;
    },

    async removeManager(id: string, userId: string): Promise<Organisation> {
      const org = await mustFind(id);
      const updated = await organisations.update(
        id,
        { managerIds: org.managerIds.filter((m) => m !== userId) },
        deps.now(),
      );
      if (updated === null) throw notFound();
      return updated;
    },

    async invite(
      id: string,
      entries: { email: string; name?: string | undefined }[],
    ): Promise<{ invited: number; skipped: number }> {
      const org = await mustFind(id);
      if (org.status !== "active") throw bad("This organisation is archived.", "ARCHIVED");
      if (entries.length === 0 || entries.length > MAX_INVITES_PER_REQUEST)
        throw bad(`Invite between 1 and ${String(MAX_INVITES_PER_REQUEST)} people at a time.`);
      const seen = new Set<string>();
      const rows = [];
      const tokens = new Map<string, string>();
      for (const e of entries) {
        const email = normaliseEmail(e.email);
        if (seen.has(email)) continue;
        seen.add(email);
        const token = generateToken();
        tokens.set(email, token);
        rows.push({
          organisationId: id,
          email,
          name: e.name,
          tokenHash: hashToken(token),
          expiresAt: expiry(),
        });
      }
      const created = await members.createMany(rows, deps.now());
      for (const m of created) await sendInvite(org, m, tokens.get(m.email) ?? "");
      return { invited: created.length, skipped: rows.length - created.length };
    },

    async resend(membershipId: string): Promise<void> {
      const m = await members.findById(membershipId);
      if (m?.status !== "invited") throw notFound();
      const org = await mustFind(m.organisationId);
      const token = generateToken();
      const updated = await members.reissue(m.id, hashToken(token), expiry());
      if (updated === null) throw notFound();
      await sendInvite(org, updated, token);
    },

    /** Withdraws an invitation, or removes a member and takes back the access the organisation gave them. */
    async removeMember(membershipId: string, actorId: string): Promise<void> {
      const found = await members.findById(membershipId);
      if (found === null) throw notFound();
      // Read what we need BEFORE revoking: the stored row changes under us.
      const wasJoined = found.status === "joined";
      const { userId, organisationId } = found;
      const revoked = await members.revoke(membershipId, deps.now());
      if (revoked === null) throw notFound();
      if (wasJoined && userId !== undefined) await revokeGrants(userId, organisationId, actorId);
    },

    report: async (id: string): Promise<OrganisationReport> => report(await mustFind(id)),

    /* ----- Managers ----- */

    managed: (userId: string) => organisations.listManagedBy(userId),

    /** A manager reads only an organisation they are listed on. Anyone else gets the same "not found". */
    async reportForManager(id: string, userId: string): Promise<OrganisationReport> {
      const org = await organisations.findById(id);
      if (org?.status !== "active" || !org.managerIds.includes(userId)) throw notFound();
      return report(org);
    },

    /* ----- Learners ----- */

    /** What the person sees before deciding. Unknown, used and expired links look the same. */
    async previewInvitation(
      token: string,
    ): Promise<{ organisationName: string; courses: string[] }> {
      const m = await members.findByHash(hashToken(token));
      if (m?.status !== "invited" || m.expiresAt <= deps.now()) throw notFound();
      const org = await organisations.findById(m.organisationId);
      if (org?.status !== "active") throw notFound();
      const courses = await coursesOf(org.courseSlugs).catch(() => [] as Course[]);
      return { organisationName: org.name, courses: courses.map((c) => c.title) };
    },

    /**
     * Joins the group with the learner's own sharing choice and enrols them in the group's courses. The invitation
     * is for one address: a signed-in account with a different address gets "not found", which does not confirm
     * that the invitation exists.
     */
    async accept(token: string, user: User, shareProgress: boolean): Promise<Membership> {
      if (user.emailVerifiedAt === undefined)
        throw bad("Confirm your email address first.", "EMAIL_NOT_VERIFIED");
      const hash = hashToken(token);
      const found = await members.findByHash(hash);
      if (found === null || found.email !== normaliseEmail(user.email)) throw notFound();
      if (found.status === "joined" && found.userId === user.id) return found; // already done: idempotent
      const org = await organisations.findById(found.organisationId);
      if (org?.status !== "active") throw notFound();
      const joined = await members.accept(hash, user.id, shareProgress, deps.now());
      if (joined === null) throw notFound();
      await enrolInto(org, user.id);
      await system("organisation.join", user.id, org.id, shareProgress ? "sharing" : "not sharing");
      return joined;
    },

    async mine(userId: string) {
      const rows = (await members.listForUser(userId)).filter(
        (m) => m.status === "joined" || m.status === "invited",
      );
      const out = [];
      for (const m of rows) {
        const org = await organisations.findById(m.organisationId);
        if (org === null) continue;
        out.push({ membership: m, organisation: { id: org.id, name: org.name } });
      }
      return out;
    },

    async setSharing(
      membershipId: string,
      userId: string,
      shareProgress: boolean,
    ): Promise<Membership> {
      const updated = await members.setSharing(membershipId, userId, shareProgress);
      if (updated === null) throw notFound();
      await system(
        "organisation.sharing",
        userId,
        updated.organisationId,
        shareProgress ? "sharing" : "not sharing",
      );
      return updated;
    },

    async leave(membershipId: string, userId: string): Promise<void> {
      const left = await members.leave(membershipId, userId, deps.now());
      if (left === null) throw notFound();
      await revokeGrants(userId, left.organisationId, userId);
      await system("organisation.leave", userId, left.organisationId);
    },

    /* ----- Account export and deletion ----- */

    async exportForUser(userId: string) {
      const rows = await members.listForUser(userId);
      const out = [];
      for (const m of rows) {
        const org = await organisations.findById(m.organisationId);
        out.push({
          organisation: org?.name ?? null,
          status: m.status,
          sharesProgress: m.shareProgress ?? null,
          joinedAt: m.joinedAt?.toISOString() ?? null,
          leftAt: m.leftAt?.toISOString() ?? null,
        });
      }
      return out;
    },

    forgetUser: (userId: string) => members.forgetUser(userId),
  };
}
