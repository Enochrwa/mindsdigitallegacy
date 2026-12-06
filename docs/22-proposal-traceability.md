# 22 — Proposal traceability and gap plan

> Status: **v0.1** · 2026-12-07. Re-reads *MDL Project Overview and Partnership Proposal* (November 2026) section
> by section against the repository at `main` `f51e781` and records what is built, partly built, or not built.
> The stories it creates (G, L, B, M, F11 to F15) are scheduled in [`10-sprint-backlog.md`](10-sprint-backlog.md)
> and [`05-sprint-plan.md`](05-sprint-plan.md). Estimates are team-hours and are guesses until Sprint 8 shows our speed.
> "Not found" means a search of routes, modules and content files found nothing; it is not proof of absence.

## 1. Findings that matter most

The proposal's own rule (sections 1, 5, 13, 20) is that MDL must not claim services, work or capacity it does not
have. The public site breaks that rule in five places. These are small to fix and **must be fixed before public launch**.

| ID | Finding | Evidence | Proposal anchor |
| --- | --- | --- | --- |
| X-1 | Portfolio page says "Examples of the systems, websites and training programs MDL **delivers**" and "Selected work" over six example projects; no case has evidence | `routes/portfolio.tsx`, `lib/content.ts` `projects` | s20: portfolio needs verified evidence |
| X-2 | Corporate page promises "Certificates of completion" and "Progress reports for management"; neither feature exists | `routes/corporate.tsx`; certificates are in the post-launch list of doc 05 | s4.4, s20 |
| X-3 | Only internship postings say "Open now" or "Opening soon". Services, sectors and course categories (including Java, C/C++, Python, video editing) have no open/planned label; the Academy page says "Flexible classes — in person, online or weekend" and offers a "Register for a course" form listing every planned course; the real catalogue is 2 courses, 11 lessons, 0 videos | `PostingCard.tsx`; `routes/academy.tsx`; `backend/content/academy.json` | s2.4 honesty, s5, s20 |
| X-4 | Contact page shows only "Kigali, Rwanda": no email, telephone or registered name | `routes/contact.tsx`, `Layout.tsx` | s20 |
| X-5 | "Security assessments" is listed as a service; the proposal says specialist security work needs qualified people and must be declined otherwise | `lib/content.ts` services | s4.1B |

**Update 2026-12-07 (branch `feat/sprint-7-honesty-fixes-g1-g7`): X-1 to X-5 are closed in code** by G1 to G6, each with a test
(`frontend/src/lib/honesty.test.ts`, `frontend/src/components/site/honesty.test.tsx`). Two things remain for people, not code:
the real contact details and legal name (F12, F2, F13) and the founders' final status labels (F11). The launch gate lists
both as manual items.

## 2. Section-by-section status

| Proposal section | Built | Not built or partial | Story |
| --- | --- | --- | --- |
| 2 Identity, tagline, values | Name, tagline, logo, about page | Values not shown as commitments anywhere checkable | G5 |
| 4.1 Technology Solutions (web, apps, IT support, data, creative) | Public services page; `service_request` lead form; lead pipeline (new, contacted, qualified, converted, closed, spam) | Services are delivered offline, so the platform only needs intake and tracking. No client or project record; no scope, estimate, milestone or decline-reason fields | B1 to B4 |
| 4.2 Training Academy: course areas | 2 published courses, open access; referral and code unlock; admin course editor; YouTube and R2 video | Planned: 3 launch courses of 8 to 12 videos (doc 10). Six proposal areas are only a list on the site | L1, G3 |
| 4.2C Practical exercises, competencies, assessment | Lesson blocks: video and reading. Code comment says "room to add quiz and assignment later" | No quiz, assignment, pass mark, competency record or completion rule | L2, L3 |
| 4.2C Group learners by skill and goal | Courses have a `level` and the course list filters by it | Learner self-assessed level and "start here" not found | L5 |
| 4.2C Assign courses only to capable instructors | A role `instructor_mentor` exists | Not found: course ownership, instructor-only edit rights, agreement record before publishing (doc 10 growth rules require one) | L6 |
| 4.2 Certificates | Not found | Certificate and public verification page | L4 |
| 4.3 Internships: types, departments, safeguards, supervisor rule, no-guarantee notice | Built and audited in Sprint 4 (supervisor required, capacity guard, guardian rule, status events, notes hidden from applicants) | Department list differs from the proposal (section 4 below). "Document participation" has supervisor feedback only; no completion letter or project-work record | M3, M4 |
| 4.4 Corporate and institutional | `corporate` lead form (organization, course area) | No organisation accounts, group enrolment, needs-assessment step, or organisation progress report | B7 |
| 5 Sectors | Sectors page | Labelled as capabilities, not as delivered work (see X-3) | G3 |
| 6 Pillars working together | Not a feature | A client record that links a project, its training group and any interns would show it | B1 |
| 7 and 8 Partners and partnership models | `partner_inquiry` lead kind | No partner record, model (co-founder, technical, training, institutional, consultant, mentor, investor), agreement status or instructor onboarding | M1 |
| 9 Team and governance | Staff roles (admin, support, supervisor, instructor_mentor, editor) | No public team page; only verified names may appear (s20) | G5, F13 |
| 10 Revenue streams | None (free, referral-unlocked model) | Paid products wait for MoMo (post-launch list). Per-project cost, estimate and profit or loss not recorded | B2 |
| 11 Client delivery process (7 steps) | Lead stages cover step 1 only | Steps 2 to 7 have nowhere to live | B1, B2, B6 |
| 12 Performance and impact (7 measures) | Admin overview: sign-ups, lead counts by status and kind, referral funnel, course counts, enrolment stats; pilot readout | Clients served and satisfaction, systems delivered and active, competencies, interns completing and project output, time or cost saved, active partnerships, project quality and delivery issues | M2 |
| 13 Roadmap (two or three services first) | Plan is already staged | Founders have not chosen the initial services (open decision in doc 01 s11) | F11 |
| 14 Risks and safeguards | Access control, audit, backups scripts, intern capacity guard | Same list as doc 05 s9; no new engineering risk | n/a |
| 20 Information before external circulation | See section 3 below | | F12 to F15, G3 to G5 |

## 3. Proposal section 20 checklist (information the site and documents still lack)

| Item | State | Owner | Story |
| --- | --- | --- | --- |
| Registered legal name, number, legal status | Not recorded (`legal.ts` has no name) | Founder A | F12, G5 |
| Official location, telephone, email, website, social accounts | Location only | Founder A | F12, G4 |
| Names and roles of team and confirmed partners | None on site | Both | F13 |
| Services already delivered, activities completed | None recorded | Both | F14 |
| Portfolio links, screenshots, case studies | None | Both | F14, B5 |
| Courses, internships, services currently open | Internships only | Founder B | F15, G3 |
| Official contact and application path for partners | Generic contact form | Founder A | F12, M1 |

## 4. Internship departments: proposal versus site

| Proposal (10) | Site (10) | Note |
| --- | --- | --- |
| Software and Web Development | Software Development; Web Development | Split in two on the site |
| Mobile Application Development | Mobile Development | Match |
| IT Support and Networking | IT Support & Networking | Match |
| Cybersecurity Awareness and Defensive IT | Cybersecurity | Rename to match the safeguard in s4.1B |
| Data Analysis and Business Intelligence | Data & Analytics | Match |
| UI/UX and Graphic Design | Graphic Design & Multimedia | UI/UX not named |
| Digital Marketing and Content Creation | Digital Marketing | Content not named |
| Business Administration and Customer Relations | Administration & Customer Service | Match |
| Project Management and Operations | not present | Missing |
| Research, Innovation and Digital Education | Training & Education | Partial |

Decision needed from Founder B: align to the proposal, or keep the site's list and say so in the next version of the
proposal. Either way, a posting must still have a supervisor before it can publish (already enforced).

## 5. What this plan does not add

Specialist services (IT support visits, cybersecurity work, design, media production) are delivered by people, not by
the platform. The platform's job is intake, tracking and evidence. Paid products, MoMo and Airtel Money, a software
storefront, organisation accounts beyond B7, a native app and WhatsApp reminders stay in the post-launch list.
