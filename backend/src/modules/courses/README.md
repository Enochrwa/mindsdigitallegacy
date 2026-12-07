# courses (planned: Sprint 2)

Courses, lessons (YouTube video IDs), enrolment and progress. Video IDs are returned only to enrolled,
unlocked learners (ADR-0005). Design: `docs/03-lld.md` sections 3 and 5.

## Sprint 8 additions

- Lesson kinds `quiz` and `assignment` (see `../assessments/`). The courses service reports completion only when
  assessed lessons have a passed attempt or an accepted submission, and records the competencies shown.
- `Course.ownerId` and the per-course access rule live in `../admin/course.access.ts`; certificates are in
  `../certificates/`, instructor agreements in `../instructors/`.
- Decisions: ADR 0012, 0013 and 0014 in `docs/adr/`.
