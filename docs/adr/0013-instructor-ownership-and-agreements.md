# ADR 0013: Course ownership, the instructor role and agreements before publishing

Status: accepted (December 2026). Sprint 8, L6.

## Context

The proposal (section 8) says guest instructors teach only under a written agreement and only on their own material.
Before Sprint 8 every person with `courses:write` could edit every course, and `instructors` on a course was only a
list of names. The work card spoke of an `instructor_mentor` role; that is an **account category** (a self-description,
never a permission, ADR 0008) and no such role existed.

## Decision

1. **A new role, `instructor`.** It holds `admin:access`, `courses:read`, `courses:write` and `assignments:review`.
   Like all staff it needs two-step verification.
2. **`courses:manage_all`** (admin, editor) is the permission to reach every course. Without it a person reaches only
   courses where `course.ownerId` is their own id. Categories are changed only with `manage_all`.
3. **Not yours means not found.** Every course, section, lesson, bulk and publish route resolves the course first
   (`createCourseAccess`) and answers `404`, exactly like a course that does not exist, so ids cannot be probed. A test
   walks every such route as another instructor.
4. **The creator owns the course.** `POST /courses` and quick-create set `ownerId` to the creator. Only
   `courses:manage_all` can reassign (`PUT /admin/courses/:id/owner`); the new owner must be able to write courses.
   Reassigning is audited (`admin.course.owner`).
5. **An agreement is recorded, not generated.** `instructoragreements` holds user, version, accepted date and the staff
   member who recorded it. The text is lawyer work (F15); a signed copy is kept off-platform. `CURRENT_AGREEMENT_VERSION`
   (`2026-12`) is the version required; raising it asks everyone to accept again. Only `instructors:manage` (admin)
   records agreements (`admin.instructor.agreement`).
6. **Publishing is gated.** A course cannot go live (status change, publish-all, quick-create with publish) unless the
   owner has the current agreement, **or** the owner is staff with `courses:manage_all` (admin or editor, covered by
   their own terms), **or** the course has no owner. This widens the card's wording ("unless an admin owns it") to editors
   on purpose; narrow it in `ownerProblems` if the founders disagree.
7. **Assignment review follows ownership.** An instructor sees and reviews only submissions to their own courses;
   others answer `404`.

## Consequences

- Existing courses from the content file have no owner, so staff manage them together as before.
- The console shows each course's owner and whether the agreement lets it publish.
- Purging an instructor's account deletes their agreement records; courses they owned keep a dangling `ownerId` that
  resolves to "(removed account)" and can be reassigned.
