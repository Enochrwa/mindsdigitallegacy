# 24 — Work cards

> Status: **v0.1** · 2026-12-07. One card per queued task, in the order of [`23-developer-handoff.md`](23-developer-handoff.md)
> section 4. Each card says what to change, where to start, how you know it is done, and what to update. Paths are
> relative to the repository root. "Search" means the exact place was not checked when this was written; find it
> with the command given. Every card also needs: tests that fail when the behaviour is removed, a filled-in pull
> request template, and the Definition of Done in `docs/05-sprint-plan.md` section 7.

How to read a card: **Why** (proposal or finding), **Start in**, **Do**, **Done when**, **Update**, **Blocked by**.

---

## Sprint 7 addendum: honesty fixes (G1 to G7)

### G1 Portfolio says "examples", not delivered work (1.5 h)

- **Why:** finding X-1 (`22-proposal-traceability.md`). The proposal forbids claiming work without evidence (s20).
- **Start in:** `frontend/src/routes/portfolio.tsx`, `projects` in `frontend/src/lib/content.ts`.
- **Do:** change the page title, meta description and Open Graph text (they say "delivers") and the hero ("Selected
  work") to "Examples of what we can build". Add a visible line on each card: "Illustrative example, not a delivered
  project". Do not invent client names or results.
- **Done when:** no text on the page or in its meta tags says MDL delivered or completed these; a test asserts the
  label is rendered for every item in `projects`.
- **Update:** note in `22` that X-1 is closed. **Blocked by:** nothing. B5 later replaces the cards with real cases.

### G2 Corporate page stops promising what does not exist (1 h)

- **Why:** X-2. **Start in:** `frontend/src/routes/corporate.tsx` (the six-item checklist).
- **Do:** keep "Needs assessment", "Programs tailored to your sector", "On-site, online or hybrid delivery",
  "Post-training support" only if the founders confirm them (F15). Remove "Certificates of completion" and
  "Progress reports for management", or label each "Coming soon". Restore them when L4 and B7 ship.
- **Done when:** a test lists the checklist and fails if either item appears without a Coming soon label.
- **Blocked by:** F15 for the other four items; until then keep them and mark as "on request".

### G3 One status per offer: Open now, Pilot, Coming soon (2.5 h)

- **Why:** X-3. Today the Academy page says "Flexible classes — in person, online or weekend" and offers a
  "Register for a course" form listing every planned course (Java, C/C++, video editing...). The real catalogue is
  2 courses, 11 lessons, 0 videos. Only internship postings say "Open now" (`components/internships/PostingCard.tsx`).
- **Start in:** `frontend/src/lib/content.ts` (`services`, `sectors`, `courseCategories`, `allCourses`),
  `routes/academy.tsx`, `routes/services.tsx`, `routes/sectors.tsx`, `routes/index.tsx`, `routes/corporate.tsx`.
- **Do:** (1) add `type OfferStatus = "open" | "pilot" | "soon"` and a `status` on every service, sector and course;
  one constant is the only source. (2) A small `StatusBadge` component renders it. (3) Academy page: list published
  courses from the API first (they link to `/courses/...`); show the remaining planned courses under "Coming soon".
  (4) Rename the form to "Tell us what you want to learn" with "Notify me" as the button, and remove the "in person,
  online or weekend" promise unless the founders confirm it. (5) Interest forms may stay; their wording must not
  imply a seat is reserved.
- **Done when:** a test fails when any offer lacks a status; Academy hero and form no longer promise classes that
  are not running; all unconfirmed offers show Coming soon.
- **Blocked by:** F11 for the final statuses. Until then: the 2 published courses and open internships are Open now,
  everything else is Coming soon.

### G4 Contact details from one constant (1.5 h)

- **Why:** X-4, proposal s20. **Start in:** `routes/contact.tsx`, footer in `components/site/Layout.tsx`
  (line "© ... Kigali, Rwanda"), `routes/privacy.tsx`, `routes/terms.tsx`, `routes/support.tsx`.
- **Do:** add `CONTACT` (email, phone, address, hours, each optional) to `frontend/src/lib/content.ts` or a new
  `lib/company.ts`. Render only fields that are set; never invent values. Replace hard-coded location text.
- **Done when:** contact page, footer and legal pages read the same constant; a test proves empty fields are not shown.
- **Blocked by:** F12 for real values; ship with only the location until then.

### G5 Registered name; verified team only (1 h)

- **Why:** proposal s20. **Start in:** `frontend/src/lib/legal.ts` (add a `COMPANY` record next to `COMPLIANCE`),
  `routes/about.tsx`, footer.
- **Do:** `COMPANY: { legalName?, registrationNumber? }`; footer and legal pages show it when set. On the about page,
  state the values as commitments (proposal s2.4) and show people or partners only from a list where each entry has
  a `confirmed: true` and permission recorded (F13). Empty list means nothing is shown.
- **Done when:** with an empty `COMPANY` nothing is invented; test covers set and unset.
- **Blocked by:** F2 and F13 for values.

### G6 Security wording (1 h)

- **Why:** X-5, proposal s4.1B. **Start in:** `services` in `frontend/src/lib/content.ts` (the "Cybersecurity & Digital Safety" item).
- **Do:** replace "Security assessments" with "Cybersecurity awareness and safe-practice training". Add one line on
  the services page: specialist work is done by qualified partners or declined.
- **Done when:** the word "assessments" no longer appears in that service; text reviewed by Founder A.

### G7 Launch gate: new manual items, stale comment (0.5 h)

- **Start in:** `scripts/launch-check.mjs` (`manual(...)` calls), `frontend/src/lib/launch-check.test.ts`, comment at
  the top of `frontend/src/lib/legal.ts`.
- **Do:** add manual items: contact details published (G4), legal name published (G5), every offer shows its true
  status (G3). Fix the comment: the command is `node scripts/launch-check.mjs`; there is no root `package.json`.
- **Done when:** the test counts the new manual items; the script lists them.

---

## Sprint 8: learning quality (L1 to L6)

> **Status 2026-12-07:** all six cards built on `feat/sprint-8-learning-quality`; see the status note in
> [10-sprint-backlog.md](10-sprint-backlog.md) for what differs from these cards (no videos invented, no cohort
> grouping, a real `instructor` role instead of the non-existent `instructor_mentor`).

### L1 Launch course content (4 h code time, mostly content)

- **Why:** doc 10 plan: three launch courses, 8 to 12 lessons each. Today: `backend/content/academy.json` has
  `introduction-to-computers` (5 lessons) and `internet-and-email` (6), no videos.
- **Start in:** `backend/content/academy.json`, `npm run check:academy`, `npm run seed:academy`, `npm run videos:check`,
  admin console video importer (`components/admin/VideoImporter.tsx`).
- **Do:** with Founder B, add Office and productivity and Web development basics; add real unlisted YouTube IDs or R2
  uploads; keep each lesson `summary` honest. Run the three scripts. Update ADR-0005's open question once an embed is
  verified on the real domain.
- **Done when:** `check:academy` passes; every launch lesson has a video or is marked `reading`; `videos:check` is clean.
- **Blocked by:** F9 (recorded videos).

### L2 Quiz and assignment lessons (8 h)

- **Why:** proposal s4.2C ("practical exercises"; competencies). `LESSON_KINDS` is `["video","reading"]` in
  `backend/src/modules/courses/courses.types.ts` and a comment says quiz and assignment can be added.
- **Start in:** `courses.types.ts`, `content.schema.ts` (the `lesson` and `block` schemas), `courses.model.ts`,
  `courses.dto.ts`, `courses.service.ts`, `frontend/src/components/academy/LessonPlayer.tsx`, admin
  `components/admin/LessonDialog.tsx` and `BlocksEditor.tsx`.
- **Do:** add lesson kind `quiz` (questions with options, correct answer(s), explanation, pass mark, max attempts)
  and `assignment` (instructions, submission as text or https link, manual review by staff). Store attempts per
  learner in a new `quizAttempts` collection (repository, Mongo and in-memory versions). The **API must never send
  correct answers** to the browser; grading happens only on the server in `POST .../attempts`. Rate limit the route;
  idempotency key on submit.
- **Done when:** tests prove (a) correct answers are absent from every learner response, (b) attempts cap is
  enforced, (c) a replayed submit does not double count, (d) a learner cannot read or submit for another learner's
  enrolment (IDOR), (e) schema rejects a quiz with no correct option.
- **Update:** `docs/07-data-model.md`, `courses/README.md`, ADR for the grading rule. Extend account export and purge.
- **Watch:** frontend bundle budget (505 of 520 KB); keep the quiz UI small.

### L3 Course completion and competency rule (3 h)

- **Depends on:** L2. **Start in:** `courses.service.ts` (progress percent is computed from required lessons here).
- **Do:** a course is complete when all required lessons are done **and** every required quiz is passed. Record
  `completedAt` on the enrolment and the list of competencies (a `competencies: string[]` on lessons or course
  `outcomes` mapped by the editor). Show completion and competencies in `routes/learning.tsx`.
- **Done when:** unit tests cover completing, failing a quiz, and an unpublished lesson not blocking completion.

### L6 Instructor ownership and agreement record (5 h)

- **Why:** proposal s4.2C ("assign courses only to capable instructors") and the growth rule in doc 10 (written
  agreement before publishing). Today `instructors` on a course is only a list of name and title, and a role
  `instructor_mentor` exists but its permissions are not tied to specific courses.
- **Start in:** `courses.model.ts`, `courses.admin.ts`, `modules/admin/content.routes.ts`,
  `modules/auth/permissions.ts`, `routes/admin.courses.$id.tsx`.
- **Do:** add `ownerId` to a course; an `instructor_mentor` with `courses:write` may edit only courses they own;
  add an `instructorAgreements` record (user, version, accepted on, accepted by staff). Publishing a course whose
  owner has no accepted agreement is refused unless an admin owns it. Audit every change.
- **Done when:** IDOR test (instructor A cannot read or edit instructor B's course); publish-without-agreement test.
- **Blocked by:** F15 (agreement text).

### L4 Certificates with a public verification page (6 h)

- **Why:** corporate page and proposal s4.4; doc 05 lists certificates as post-launch. **Depends on:** L3.
- **Do:** new module `modules/certificates/` (copy the pattern in doc 23 section 3): `certificates` collection with a
  random unguessable id (at least 128 bits), learner id, course id, issued date, revoked flag. Public route
  `GET /api/v1/certificates/:id` returns only name, course, date, and "valid"; unknown and revoked ids return the
  same neutral message. A frontend route (`routes/certificate.$id.tsx`) with a printable layout. The learner can
  hide the public page. Staff can revoke (`certificates:manage`, audited).
- **Done when:** tests prove no email or user id leaks, unknown and revoked look identical, hidden pages 404.
- **Blocked by:** F5 for what a certificate may claim.

### L5 Learner level and "start here" (2 h)

- **Why:** proposal s4.2C ("group learners by existing skills and goals"). Courses already have `level` and the
  course list already filters by it (`routes/courses.index.tsx`), so only the learner side is missing.
- **Start in:** `modules/users` profile fields and `frontend/src/lib/profile.ts`, `components/account/AboutYouFields.tsx`.
- **Do:** optional self-assessed level and goal on the profile (not required to register); the courses page highlights
  the course matching it; pilot cohort grouping can read the same field.
- **Done when:** profile validation tests and a rendered "start here" test.

---

## Sprint 9: client delivery pipeline (B1 to B7)

> **Status 2026-12-11: built** on `feat/sprint-9-client-delivery` (open a PR). Evidence per story is in
> `10-sprint-backlog.md` ("Sprint 9 progress"); decisions are in [ADR 0015](adr/0015-client-delivery-pipeline.md).
> Where the cards below say ADR 0015 was next to write, it is written. The two checklist items removed in G2 are
> restored (certificates and reports, "On request").

Proposal s11 has seven steps; today only step 1 (a lead of kind `service_request`) exists
(`modules/leads`, statuses new, contacted, qualified, converted, closed, spam).

### B1 Client and project data model (5 h)

- **Do:** write an ADR first (0012). New module `modules/projects/` with `clients` and `projects`. A project links a
  lead, a client, stage (intake, assessment, design, agreement, build, handover, support, closed), people, optional
  training group (B7) and interns. Stage changes use a rules file with a transition table (see
  `internships.rules.ts` for the style) and write audit events. Convert action on a lead creates the client and project.
- **Done when:** transition-table tests (allowed and refused), conversion is idempotent, audit events exist.

### B2 Project record in the admin console (7 h)

- **Depends on:** B1. **Do:** admin screens under `routes/admin.projects.*.tsx`: scope included and excluded, estimate
  (hours, cost), people, payment milestones, expected profit or loss. Permission `projects:read` and
  `projects:manage` (add to `permissions.ts`; deny by default). CSV export must be formula-injection safe (reuse the
  internships export helper; search `grep -rn "formula" backend/src`).
- **Done when:** a support role without `projects:manage` cannot read or write; export test with `=cmd` cells.

### B3 Agreement tracking and the build gate (3 h)

- **Depends on:** B1, B2. **Do:** attach proposal and agreement files via the existing R2 storage module
  (`core/storage`, `docs/14-media-storage.md`); status draft, sent, signed. A project cannot move to `build` unless
  one agreement is signed. **Done when:** gate test; file type and size limits tested.
- **Blocked by:** template text from a lawyer (F5, F15); the code does not depend on the wording.

### B4 Deeper service-request intake (3 h)

- **Start in:** `modules/leads/leads.schema.ts`, `components/site/leadFields.ts`, `routes/services.tsx`.
- **Do:** add sector, current process, budget band, timeline; add a staff field "beyond our competence" with a reason
  that closes the lead and sends a fixed polite reply. **Done when:** strict schema rejects unknown fields; reply
  text contains no personal data from other leads.

### B5 Case studies replace illustrative cards (5 h)

- **Depends on:** B1. **Do:** `caseStudies` collection managed in admin: title, sector, result, evidence link,
  `clientConsent` (who, when, how). Public portfolio reads only published entries. Publishing requires consent
  recorded. When there are none, the portfolio page says "Case studies coming soon" and keeps the G1 examples.
- **Done when:** unpublished and no-consent entries never appear in any public response (contract test).
- **Blocked by:** F14 (real clients and written consent).

### B7 Institutional training groups and reports (6 h)

- **Depends on:** L3, L4. **Do:** `organisations` (name, contact), group enrolment from an invitation list, a
  per-organisation report (completion, quiz results, certificates). Reports show only what each learner agreed to
  share with their organisation (consent flag at invite). Then restore the two checklist items removed in G2.
- **Done when:** a learner who did not consent appears only as a count; organisation staff see only their own group.

### B6 Post-delivery review (3 h)

- **Depends on:** B2. **Do:** a reminder for staff N days after handover (reuse the scheduled job pattern in
  `modules/retention`), a short client satisfaction form with a one-time link, the result stored on the project.
- **Done when:** link is single use and expires; job is idempotent (run twice, one reminder).

---

## Sprint 10: partners, impact and people (M1 to M6)

### M1 Partner records and agreement tracking (5 h)

- **Why:** proposal s7 (nine partner profiles) and s8 (seven models; written agreement before work).
- **Start in:** `partner_inquiry` leads in `modules/leads`. **Do:** `partners` collection with profile type, model,
  agreement status (none, drafted, signed), notes, linked lead; staff cannot mark a partner "working" without a signed
  agreement; public partner page and application form (reuse `LeadForm`). **Done when:** gate test and permission test.

### M2 Impact dashboard (6 h)

- **Why:** proposal s12 lists seven measures. **Start in:** `modules/admin/system.routes.ts` (overview), `pilot/readout.ts`
  (pure-function style), `components/admin/Charts.tsx`.
- **Do:** compute from real data: clients and satisfaction (B1, B6), systems delivered and in use (B2), learners trained,
  completion and competencies (L3), interns accepted, completing and project output (M3), active partnerships (M1);
  "time or cost saved" is staff-entered and labelled as such; delivery issues from project notes. Every figure shows
  its source and date. CSV export. **Done when:** unit tests of each calculation with small hand-checked data;
  no figure appears without a source label. **Watch:** bundle budget.

### M3 Intern completion record (4 h)

- **Why:** proposal s4.3C ("document participation"). Today supervisor feedback exists, nothing the intern can keep.
- **Start in:** `modules/internships` placements and `internships.extras.*`. **Do:** record learning outcomes and
  project-work links at the end of a placement; a completion letter built from supervisor feedback **marked as shareable**;
  the intern downloads only their own. **Done when:** reviewer notes and scores never appear (contract test, as in I9).

### M4 Internship department alignment (1 h)

- **Start in:** `departments` in `frontend/src/lib/content.ts`, `backend/src/modules/internships/internships.labels.ts`.
- **Do:** apply the founders' decision from doc 22 section 4 (align to the proposal's ten, or keep ours); migrate
  existing postings. **Blocked by:** Founder B decision.

### M5 Kinyarwanda for core pages (6 h)

- **Do:** minimal i18n (no heavy library: bundle budget); translate home, courses, register, privacy; language switch;
  native review; `lang` attribute and alternate links for SEO. Locale is a preference, not personal data. **Blocked by:** reviewer.

### M6 Bug and polish reserve (6 h)

- Fixes from the pilot and from Sprints 8 and 9. Keep a list in doc 19 section 4 with severity.

---

## When you finish a card

1. Tick it in the status board at the top of `docs/10-sprint-backlog.md` (state, date, branch or pull request).
2. Add one row to the matching progress log at the bottom of that file: what changed, evidence, what is still needed.
3. If you changed a decision, add an ADR. If you added data, update `docs/07-data-model.md`.
4. Run the full checks in `23-developer-handoff.md` section 2 and paste the result in the pull request.
