import { AppError, notFound } from "../../core/errors.js";
import { can } from "../auth/permissions.js";
import type { AdminDeps } from "./admin.context.js";
import type { Course } from "../courses/courses.types.js";
import { CURRENT_AGREEMENT_VERSION } from "../instructors/instructors.types.js";
import type { User } from "../users/users.types.js";

/**
 * Who may open and change which course (L6). Staff with `courses:manage_all` (admin, editor) reach every course. Anyone
 * else with `courses:write` (an instructor) reaches only the courses they own. A course that is not theirs answers
 * "not found", exactly as a course that does not exist would, so ids cannot be probed for existence.
 */
export function createCourseAccess(
  deps: Pick<AdminDeps, "catalogueAdmin" | "users" | "agreements">,
) {
  const repo = deps.catalogueAdmin;
  const managesAll = (user: User): boolean => can(user.roles, "courses:manage_all");
  const owns = (user: User, c: Course): boolean => c.ownerId === user.id;

  /** Loads a course for this person, or answers not found. */
  async function course(user: User, id: string): Promise<Course> {
    const found = await repo.findCourseById(id);
    if (found === null || !(managesAll(user) || owns(user, found))) throw notFound();
    return found;
  }

  /** Why a course owned by this user cannot go live yet. Empty for staff owners and for ownerless courses. */
  async function ownerProblems(ownerId: string | undefined): Promise<string[]> {
    if (ownerId === undefined) return [];
    const owner = await deps.users.findById(ownerId);
    if (owner !== null && can(owner.roles, "courses:manage_all")) return [];
    const ok = await deps.agreements.hasVersion(ownerId, CURRENT_AGREEMENT_VERSION);
    return ok
      ? []
      : [
          `The course owner has no instructor agreement (version ${CURRENT_AGREEMENT_VERSION}) on record. Ask an administrator to record it, or move the course to an administrator.`,
        ];
  }

  const agreementProblems = (c: Course): Promise<string[]> => ownerProblems(c.ownerId);

  return {
    managesAll,

    /** Filter for lists and queues: undefined means "everything", otherwise only this owner's courses. */
    ownerScope: (user: User): string | undefined => (managesAll(user) ? undefined : user.id),

    course,

    async courseOfSection(user: User, sectionId: string): Promise<Course> {
      const section = await repo.findSectionById(sectionId);
      if (section === null) throw notFound();
      return course(user, section.courseId);
    },

    async courseOfLesson(user: User, lessonId: string): Promise<Course> {
      const lesson = await repo.findLessonById(lessonId);
      if (lesson === null) throw notFound();
      return course(user, lesson.courseId);
    },

    /**
     * Publishing needs the owner's written agreement on record, unless the course is staff-owned (an admin or editor,
     * covered by their own terms) or has no owner. Returns the reasons it cannot go live, empty when it can.
     */
    agreementProblems,
    ownerProblems,

    async assertPublishable(c: Course): Promise<void> {
      refuse(await agreementProblems(c));
    },

    /** The same refusal for a course that does not exist yet (quick create), judged by who will own it. */
    async assertOwnerMayPublish(ownerId: string): Promise<void> {
      refuse(await ownerProblems(ownerId));
    },
  };

  function refuse(problems: string[]): void {
    if (problems.length > 0)
      throw new AppError(
        422,
        "AGREEMENT_REQUIRED",
        "This course cannot be published yet.",
        problems.map((message) => ({ path: "course.owner", message })),
      );
  }
}
export type CourseAccess = ReturnType<typeof createCourseAccess>;
