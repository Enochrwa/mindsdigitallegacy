# 23 — Developer handoff: start here

> Status: **v0.2** · 2026-12-11 · Read this first if you are picking up the work. It tells you where we stopped,
> how to get a working copy in minutes, how the code is organised, and what to do next, in order. The detail for
> each task is in [`24-work-cards.md`](24-work-cards.md). The planning documents (05, 10, 22) explain _why_.

## 1. Where we left off

|                                                        |                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Product                                                | MDL: website and learner portal (`frontend/`), API (`backend/`), docs (`docs/`)                                                                                                                                                                                                                                                            |
| Code state                                             | Sprints 0 to 9 are **built** (Sprint 9 on its branch). Nothing has run on a hosted environment or with real learners yet                                                                                                                                                                                                                   |
| Verified 2026-12-11 on `feat/sprint-9-client-delivery` | Backend: typecheck, lint, format clean; **810 passed, 3 skipped, run against a real MongoDB 8.3.7** (the integration tests were run, not skipped). Frontend: typecheck, lint, format clean; **255 passed**; production build and bundle budget pass (546.8 of 560 KB gzip)                                                                 |
| Not run by us                                          | Playwright E2E, MongoDB integration tests, Docker image build, any GitHub Actions run, live email                                                                                                                                                                                                                                          |
| Open work branch                                       | `chore/sprint-audit-and-docs` (docs only; open a PR into `main`)                                                                                                                                                                                                                                                                           |
| Launch gate                                            | `node scripts/launch-check.mjs` → 2 automatic checks pass, 6 fail, 9 need a person. Expected until founders finish their tasks                                                                                                                                                                                                             |
| Next engineering work                                  | Sprints 7 addendum, 8 and **9 (B1 to B7) are built** on their feature branches (Sprint 8 is merged; open a PR for `feat/sprint-9-client-delivery`). Next: **Sprint 10 starting at M1** (partner records and the impact dashboard, which reads project `issue` notes and review ratings). Frontend bundle budget is now 560 KB (546.8 used) |

## 2. Get a working copy (about 10 minutes)

You need Git, **Node 24 or newer** (the backend refuses older versions) and **Bun 1.x** for the website.

```bash
git clone https://github.com/Enochrwa/mindsdigitallegacy.git && cd mindsdigitallegacy
# API, no database needed
cd backend && cp .env.example .env && npm ci && npm run dev:memory     # http://localhost:4000/api/v1/health
# Website, second terminal
cd frontend && cp .env.example .env && bun install --frozen-lockfile && bun run dev   # http://localhost:3000
```

`dev:memory` keeps everything in memory, prints a seeded admin login and the admin's two-step secret, and prints
email links in the terminal. Full guide, including real MongoDB: `docs/09-local-setup.md`.

Run the same checks CI runs before every push:

```bash
cd backend  && npm run check                     # typecheck, lint, format, tests
cd frontend && bunx tsc --noEmit && bun run lint && bunx prettier --check . && bun run test && bun run build && bun run budget
node scripts/launch-check.mjs                    # launch gate status (repo root)
```

Browser tests: `cd frontend && bun run e2e:install && bun run e2e` (needs the production build and browsers).

## 3. How the code is organised

**Backend** (`backend/src`). One folder per feature in `modules/`. A feature follows the same file pattern; copy
`modules/internships/` or `modules/pilot/` when you add one:

| File                                 | Job                                                                               |
| ------------------------------------ | --------------------------------------------------------------------------------- |
| `*.types.ts`                         | Plain types and constants (statuses, kinds). No imports from Express or Mongoose  |
| `*.rules.ts`                         | Pure functions for business rules and state machines; easiest to test             |
| `*.schema.ts`                        | Zod `strictObject` input schemas; every request body and query goes through one   |
| `*.repository.ts`                    | The interface the service uses                                                    |
| `*.model.ts`, `*.mongo.ts`           | Mongoose schema and the MongoDB implementation of the repository                  |
| `*.service.ts`                       | Use cases; takes its repositories as arguments (so tests pass fakes)              |
| `*.dto.ts`                           | What leaves the API. Learner-facing DTOs must never contain staff notes or scores |
| `*.routes.ts`                        | Express router; applies auth, permissions, rate limits                            |
| `*.test.ts`, `*.integration.test.ts` | Unit tests (no database) and real-MongoDB tests (skipped without a database)      |

Wiring points for a new feature: build the service in `app.ts`; mount a public router there or an admin router in
`modules/admin/admin.routes.ts`; add permissions to the `PERMISSIONS` list and role table in
`modules/auth/permissions.ts` (deny by default; the API checks permissions, never role names); add in-memory
repositories under `backend/src/testing/memory.*.ts` and register them in `testing/devServer.ts` so `dev:memory`,
the E2E tests and the contract tests work without a database. Audit events go through the audit log
(`modules/audit`); personal data in the account export and the purge job (`modules/retention`) must be extended
when you add a collection that holds personal data.

**Frontend** (`frontend/src`). TanStack Start with file-based routes in `routes/` (`routeTree.gen.ts` is
generated, do not hand-edit). API calls and types live in `lib/*.ts` (one file per feature, with a `.test.ts`
beside it). Admin screens are `routes/admin.*.tsx`, built from `components/admin/ui.tsx`; show or hide controls
with `useCan("permission")` but remember the server enforces again. Public marketing text and the lists of
services, sectors, courses and projects live in `lib/content.ts`. The legal state of the notices is in
`lib/legal.ts`. Strict Content Security Policy: no inline scripts or remote images; see `lib/security-headers.ts`.

**Conventions**

- Branches: `feat/...`, `fix/...`, `chore/...`. Commits: `feat(web): ...`, `fix(pilot): ...`, `test(e2e): ...`,
  `docs: ...`. One story per pull request where you can.
- Every pull request fills in `.github/pull_request_template.md` (tests that fail when behaviour is removed, strict
  input validation, no personal data in logs, docs or ADR updated, reason for any new dependency).
- Definition of Done is in `docs/05-sprint-plan.md` section 7. Security-relevant actions write an audit event.
- A decision that changes an accepted one gets a **new ADR** (`docs/adr/`), not an edit.
- Never paste credentials into chats, issues, commits or logs. CI uses `GITHUB_TOKEN`.

## 4. The work queue, in order

Pick the first row that is not Done and not blocked. Sizes are team-hours (guesses). **Cards** = `24-work-cards.md`.

| Order | ID  | Task                                                                        | Size | Needs from founders first                                                                                                     |
| ----- | --- | --------------------------------------------------------------------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------- |
| 1     | G1  | **Done** Portfolio: say "examples", not delivered work                      | 1.5  | none                                                                                                                          |
| 2     | G2  | **Done** Corporate page: stop promising certificates and reports            | 1    | none                                                                                                                          |
| 3     | G3  | **Done** One "Open now / Pilot / Coming soon" status per offer, with a test | 2.5  | F11 (which offers are open) for the final labels; start with all "Coming soon" except the 2 real courses and open internships |
| 4     | G6  | **Done** Replace "Security assessments" wording                             | 1    | none                                                                                                                          |
| 5     | G4  | **Done** Contact details from one constant (`lib/company.ts`)               | 1.5  | F12 (real details); only the location is shown until then                                                                     |
| 6     | G5  | **Done** Registered name in footer and legal pages; verified team only      | 1    | F2 (registration), F13 to fill `COMPANY` and `TEAM`                                                                           |
| 7     | G7  | **Done** Launch gate: three new manual items, fix stale comment             | 0.5  | none                                                                                                                          |
| 8     | L1  | Launch course content and videos                                            | 4    | Founder B records videos (F9)                                                                                                 |
| 9     | L2  | Quiz and assignment lessons                                                 | 8    | none                                                                                                                          |
| 10    | L3  | Course completion and competency rule                                       | 3    | L2                                                                                                                            |
| 11    | L6  | Instructor ownership and agreement record                                   | 5    | agreement text (F15)                                                                                                          |
| 12    | L4  | Certificates and public verification page                                   | 6    | L3; lawyer view on certificate wording (F5)                                                                                   |
| 13    | L5  | Learner self-assessed level and "start here"                                | 2    | none                                                                                                                          |
| 14    | B1  | Client and project data model (ADR first)                                   | 5    | none                                                                                                                          |
| 15    | B4  | Deeper service-request intake                                               | 3    | none                                                                                                                          |
| 16    | B2  | Project record in the admin console                                         | 7    | B1                                                                                                                            |
| 17    | B3  | Agreement tracking and the build gate                                       | 3    | B1, B2                                                                                                                        |
| 18    | B5  | Case studies replace illustrative portfolio                                 | 5    | B1; real clients and consent (F14)                                                                                            |
| 19    | B7  | Organisation training groups and reports                                    | 6    | L3, L4                                                                                                                        |
| 20    | B6  | Post-delivery review                                                        | 3    | B2                                                                                                                            |
| 21    | M1  | Partner records and agreement tracking                                      | 5    | none                                                                                                                          |
| 22    | M2  | Impact dashboard                                                            | 6    | B1, L3                                                                                                                        |
| 23    | M3  | Intern completion record                                                    | 4    | none                                                                                                                          |
| 24    | M4  | Internship department alignment                                             | 1    | Founder B decision (doc 22 section 4)                                                                                         |
| 25    | M5  | Kinyarwanda for core pages                                                  | 6    | native reviewer                                                                                                               |
| 26    | M6  | Bug and polish reserve                                                      | 6    | pilot feedback                                                                                                                |

Pilot tasks P6 (Kinyarwanda, now M5) and P8 (bug bash) stay open; see the Sprint 7 log in doc 10.

## 5. Blocked on people, not code

Engineers cannot close these; do not wait on them for the queue above, but do not claim the launch gate is met.

| Item                                                                                        | Owner     | Where tracked  |
| ------------------------------------------------------------------------------------------- | --------- | -------------- |
| Company registration, domain, social handles, official contact details                      | Founder A | F2, F7, F12    |
| NCSA registration and named data protection officer                                         | Both      | F3             |
| Lawyer review of privacy notice, terms, guardian consent, intern terms, certificate wording | Founder B | F5             |
| Database location decision (ADR-0003 is still **Proposed**)                                 | Both      | F4             |
| Real email delivery to Gmail, Outlook and a Rwandan mailbox (results table in doc 12)       | Founder A | C1             |
| Switch on GitHub controls and production approval; revoke any shared tokens                 | Founder A | H1, doc 16     |
| Restore from a real backup; backup machine in Rwanda                                        | Founder A | H9, doc 17     |
| Outside penetration test                                                                    | Founder A | H11, doc 18    |
| Record the first course videos; check unlisted embeds on the real domain                    | Founder B | F9, C9         |
| Choose the first services and courses; team and partner names; evidence of delivered work   | Both      | F11 to F15     |
| One clean pilot week and the signed go/no-go record                                         | Both      | doc 19, doc 21 |

## 6. Known issues and traps

- **Node version:** the backend needs Node 24+. On Node 22, dozens of tests fail for that reason alone.
- **Skipped tests are not green tests:** the 40 skipped backend tests are the MongoDB integration tests. Run them
  against a local MongoDB (doc 09 path B) before trusting a change to a repository, and expect a first CI run to
  find problems.
- **Bundle budget** was raised to 560 KB in Sprint 9 (546.8 used; staff screens are separate route chunks, the 150 KB largest-chunk limit is unchanged). A new chart or editor library will break `bun run budget`; lazy-load
  it or raise the limit with a reason in the pull request.
- **Per-course referral threshold is stored but unused.** One platform-wide threshold applies; the course editor
  says so. Do not "fix" this without an ADR (decided in doc 10, Sprint 6 log).
- **Stale comment:** `frontend/src/lib/legal.ts` mentions `npm run launch:check` at the repository root. There is no
  root `package.json`; the command is `node scripts/launch-check.mjs`. Fixed in G7.
- **`routeTree.gen.ts`** is generated by the router plugin when the dev server or build runs; commit the result.
- **Frontend lockfile:** keep only `bun.lock`; CI installs with `--frozen-lockfile`.
- **Content Security Policy** is enforced with a per-request nonce in production builds. New inline scripts, remote
  images or third-party embeds need a policy change reviewed by the person who owns security.
- **Personal data:** a new collection that stores personal data needs a retention rule (doc 07), an export entry,
  a purge entry and a line in the privacy notice before it ships.

## 7. Reading order for a new developer

1. This file. 2. `docs/05-sprint-plan.md` sections 1, 6 and 7. 3. `docs/24-work-cards.md` for the task you picked.
2. `docs/03-lld.md` and `docs/07-data-model.md` for the area you will touch. 5. `docs/04-security-and-threat-model.md`
   and `docs/15-security-review.md` before any change to auth, access, uploads or exports.
