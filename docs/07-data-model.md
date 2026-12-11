# 07 — Data model (data dictionary)

Status: implemented for Sprint 1 (identity) and Sprint 2 (academy). Referral, certificates and quizzes are planned (section 8).
Source of truth in code: `backend/src/modules/*/**.types.ts` (domain), `*.model.ts` (Mongoose), `content.schema.ts` (authoring).

## 1. Principles (why the data looks like this)

1. **Closed vocabularies.** Every status, level, language and kind is a union type, validated by Zod at the edge and by a Mongoose `enum`. No free-text categories.
2. **Public slug, internal id.** URLs use a stable lower-case kebab `slug`; relations use the internal id. Renaming a title never breaks a link or a relation.
3. **Structured content, never HTML.** Lesson text is an array of typed blocks (`heading`, `paragraph`, `list`, `note`, `code`). The web app renders them; nothing is injected as HTML.
4. **Derived data has one derivation.** Course counters (`lessonCount`, `requiredLessonCount`, `totalDurationSec`) come only from `computeCourseStats` and are recomputed on every import.
5. **Explainable change.** Each course keeps `contentVersion` and an internal `contentHash`; the importer bumps the version only when content really changed.
6. **Retire, don't delete.** Lessons removed from the source file become `draft`; learner progress keeps pointing at a real row.
7. **Strict schemas.** Mongoose `strict: "throw"`: writing an unknown field is an error, not silent data loss.
8. **Idempotency by unique index.** One enrolment per (user, course); one progress row per (user, lesson). Retries and double clicks cannot duplicate.
9. **Personal data is minimal and purgeable.** Learning rows reference `userId` only and are part of the self-service export and the deletion cascade.

## 2. Entity overview

```
Category 1───* Course 1───* Section 1───* Lesson
                  │  ▲ prerequisiteIds (Course→Course)
                  │
User 1───* Enrolment *───1 Course
User 1───* LessonProgress *───1 Lesson   (courseId copied for one-query reads)
```

## 3. Collections

### categories

| Field             | Type                 | Notes                            |
| ----------------- | -------------------- | -------------------------------- |
| slug              | string, unique       | kebab-case, stable               |
| name, description | string               | display text                     |
| order             | int                  | display order                    |
| status            | `active` \| `hidden` | hidden categories are not listed |

### courses

| Field                       | Type                                                 | Notes                                                                   |
| --------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------- |
| slug                        | string, unique                                       | public URL key                                                          |
| categoryId                  | ref categories                                       |                                                                         |
| title, summary              | string                                               | summary is the card text                                                |
| description                 | ContentBlock[]                                       | long description                                                        |
| level                       | `beginner` \| `intermediate` \| `advanced`           |                                                                         |
| language                    | `en` \| `rw` \| `fr`                                 | one language per course                                                 |
| status                      | `draft` \| `published` \| `archived`                 | draft = invisible; archived = visible only to learners already enrolled |
| order                       | int                                                  | catalogue order                                                         |
| tags                        | string[]                                             | slugs, used for filtering                                               |
| outcomes, audience          | string[], string                                     | what you will learn / who it is for                                     |
| prerequisiteIds             | ref courses[]                                        | advisory, not enforced                                                  |
| instructors                 | {name, role?}[]                                      | embedded until a real instructor entity is needed                       |
| unlockPolicy                | `{open}` \| `{referral, threshold}` \| `{code}`      | how access is granted (ADR-0002)                                        |
| stats                       | {lessonCount, requiredLessonCount, totalDurationSec} | derived, never hand-edited                                              |
| contentVersion, contentHash | int, string                                          | change tracking (hash is internal, never in API)                        |
| publishedAt, archivedAt     | date                                                 | lifecycle timestamps                                                    |

Indexes: unique slug; (status, categoryId, order); (status, level); (status, tags).

### sections

courseId, order (unique with courseId), title, summary?. Groups lessons in the outline.

### lessons

| Field               | Type                                        | Notes                                                                                          |
| ------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| courseId, sectionId | refs                                        |                                                                                                |
| order               | int                                         | reading order across the course; drafts keep their slot                                        |
| slug                | string                                      | unique within a course                                                                         |
| title, summary      | string                                      |                                                                                                |
| kind                | `video` \| `reading`                        |                                                                                                |
| status              | `draft` \| `published`                      | only published lessons reach learners                                                          |
| required            | bool                                        | counts toward course completion                                                                |
| isPreview           | bool                                        | readable without enrolment (published courses only)                                            |
| video               | {provider:`youtube`, videoId, durationSec}? | id matches `^[A-Za-z0-9_-]{11}$`; only returned to unlocked learners or on previews (ADR-0005) |
| body                | ContentBlock[]                              |                                                                                                |
| transcript          | {language, paragraphs[]}?                   | accessibility and low-bandwidth                                                                |
| resources           | {title, url (https)}[]                      |                                                                                                |

Indexes: unique (courseId, slug); (courseId, status, order).

### enrolments

| Field                                  | Type                                                                                  | Notes                                |
| -------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------ |
| userId, courseId                       | refs                                                                                  | unique together                      |
| status                                 | `active` \| `completed` \| `withdrawn`                                                |                                      |
| access                                 | {state: `locked`\|`unlocked`, unlockedAt?, via?: `open`\|`referral`\|`code`\|`admin`} | why and when access was granted      |
| enrolledAt, completedAt?, withdrawnAt? | dates                                                                                 |                                      |
| lastLessonId, lastActivityAt           |                                                                                       | powers "continue where you left off" |

### lessonprogresses

userId, courseId, lessonId (unique with userId), status `in_progress` \| `completed`, positionSec? (reserved; the web player does not report it), firstStartedAt, lastActivityAt, completedAt?.

## 4. Lifecycles

- **Course:** draft → published → archived (and back to published). Draft never visible.
- **Enrolment:** active ⇄ completed (automatic: completed when every required published lesson is complete; reopened if one is un-completed); active/completed → withdrawn → active (re-enrol restores the same row and its progress).
- **Access:** locked → unlocked (open policy: immediately; referral/code: by the Sprint 3 unlock flow).

## 5. Invariants (enforced in code and tests)

- A learner reads lesson content only with an unlocked, non-withdrawn enrolment, or on a published free-preview lesson.
- Progress writes require an unlocked enrolment and only touch the caller's own rows.
- Draft courses/lessons return 404. Archived courses 404 unless the caller is enrolled.
- Completion percentage counts only published, required lessons.

## 6. Data quality rules for authored content

`backend/content/academy.json` is validated before any import (`npm run check:academy`): unique slugs, known category and prerequisite, no self-prerequisite, published video lessons need a video, reading lessons cannot have video, published reading lessons need body, previews must be published, a published course needs ≥1 published and ≥1 required lesson. All problems are reported together.

## 7. Personal data and deletion

Personal: `enrolments`, `lessonprogresses` (user-linked). Included in `GET /users/me/export`. Purged with the user after the grace period by the purge job (`modules/retention`, Sprint 5b).

### 7.1 Purge rules (what happens when an account is permanently removed)

The job runs hourly in the API process (`ACCOUNT_PURGE_INTERVAL_MINUTES`) or from cron (`npm run purge:accounts`, `--dry` to preview). Grace period: `ACCOUNT_PURGE_GRACE_DAYS`, default 30 (**confirm the period with counsel**). It only ever touches rows that are soft-deleted, handles a batch at a time, is safe to run twice, and removes the user row last so a half-finished purge is retried.

| Collection                                        | On purge                                                                                                   |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `users`                                           | Deleted (last)                                                                                             |
| `sessions`, `authtokens`                          | Deleted                                                                                                    |
| `enrolments`, `lessonprogresses`                  | Deleted                                                                                                    |
| `entitlements`, `redemptions`                     | Deleted                                                                                                    |
| `referralcodes`                                   | Deleted                                                                                                    |
| `internshipapplications`, `internshipplacements`  | Deleted, including reviewer notes and supervisor feedback about the person                                 |
| `referrals` where the person was the **invitee**  | Deleted                                                                                                    |
| `referrals` where the person was the **referrer** | Kept: the row holds the invitee's data; the referrer id no longer resolves to anyone                       |
| `referralevents`                                  | Kept for funnel statistics; the person's ids are removed                                                   |
| `auditevents`                                     | Kept as the security record: ids only, never emails. One `system.account.purge` event is added per account |
| `leads`                                           | Not user-linked; removed by their own retention (`LEAD_RETENTION_DAYS`)                                    |

## 8. Sprint 3 collections and changes

| Collection                         | Purpose                                                  | Notes                                                                                                                     |
| ---------------------------------- | -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `referralcodes`                    | One code per learner (8 chars, no look-alike characters) | `assignedThreshold` pins the A/B variant; `status` active/disabled                                                        |
| `referrals`                        | One row per invitee                                      | Unique on invitee. Status pending/qualified/needs_review/rejected/revoked plus an internal reason the referrer never sees |
| `referralevents`                   | Append-only funnel log                                   | visit, attributed, qualified, needs_review, rejected, approved, revoked, unlocked, each with variant                      |
| `entitlements`                     | Why someone has free access                              | scope all/course, via referral/code/admin, revocable. Courses unlock and re-lock from this                                |
| `unlockcodes`, `unlockredemptions` | Ambassador, partner and promo codes                      | Atomic use counting; one redemption per person per code                                                                   |
| `settings`                         | Single versioned document                                | Optimistic concurrency (`STALE_SETTINGS`)                                                                                 |

Changed: `users` (roles support/editor, `suspendedAt`, encrypted `totp`), `sessions` (`mfaVerifiedAt`), `leads`
(pipeline fields, notes), `courses`/`categories` (`source` file or admin), `audit` (new actions, indexes).

## 9. Planned extensions (designed to fit without migration pain)

- Quizzes and certificates: new collections keyed by lessonId / enrolmentId.
- Instructors as a collection: replace the embedded array with refs.
- Content revisions: store a snapshot per `contentVersion` if editorial history is needed.
- Translations: a course per language linked by a shared `translationGroup` field.

## 9. Internship collections (Sprint 4)

| Collection               | Holds                                                                                                                                                                                                                               | Notable indexes and rules                                                               |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `internshippostings`     | Title, department, description, requirements, learning goals, mode, location, weeks, hours, pay terms, minimum age (16 or 18), slots, supervisor ids, status (`draft`, `published`, `closed`), open and close dates                 | Unique `slug`; slots may not exceed supervisors x per-supervisor limit when published   |
| `internshipapplications` | Applicant, statement, https links, availability, `under18`, guardian (name, relationship, contact, verification), status, `events[]` (history), `notes[]` (staff only), message to applicant, consent version, agreement acceptance | **Unique `{postingId, userId}`** (idempotent apply); status changes are compare-and-set |
| `internshipplacements`   | Application, posting, intern, supervisor, dates, status (`active`, `completed`, `ended_early`, `cancelled`), agreement version, `feedback[]` (with `visibleToIntern`), outcome summary                                              | **Unique `applicationId`**; only an active placement can end or take feedback           |

Personal data: applications and placements are personal data. They are in the user export (applicant view, no
notes), removed on account purge, and the guardian's contact details are kept only for under-18 applicants.

## 10. Sign-in provider accounts (social sign-in)

| Collection        | Holds                                                                                              | Rules                                                                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `oauthidentities` | `userId`, `provider`, `subject` (the provider's id), the `email` the provider showed, `lastUsedAt` | Unique `{provider, subject}` and `{userId, provider}`. Deleted on account purge. Listed in the person's data export (provider and email only) |

A social-only account has an empty `passwordHash`. It cannot pass a password check, and can add a password later with "Forgot password".
No provider access tokens or refresh tokens are stored: they are used once during sign-in and discarded.

## 11. Account profile, privacy and security fields (users)

Added to `users` (all optional or defaulted, so older accounts keep working):

| Field                                             | Meaning                                                                                                                                                                   |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `username`                                        | Unique, lower-case, 3-30 characters; partial unique index (only where present).                                                                                           |
| `country`, `city`, `organization`, `bio`, `phone` | Personal details. `country` is ISO 3166-1 alpha-2.                                                                                                                        |
| `language` (`en`/`rw`/`fr`), `timeZone` (IANA)    | Preferences.                                                                                                                                                              |
| `skills`, `interests`                             | Up to 20 short labels each, de-duplicated.                                                                                                                                |
| `categories`                                      | Self-described purpose. **Never a permission.**                                                                                                                           |
| `privacy`                                         | `visibility` (public/members/private), `discoverable`, `showOnlineStatus`, `show{email,phone,bio,organization,city,skills,interests}`. Email and phone default to hidden. |
| `notifications`                                   | `email`, `inApp`, `push`. Security alerts are not a setting.                                                                                                              |
| `avatar`                                          | `{contentType, updatedAt}`; the bytes are in `profileimages`.                                                                                                             |
| `deactivatedAt`                                   | Account paused; cleared by signing in.                                                                                                                                    |
| `pendingEmail`                                    | `{email, tokenHash, expiresAt}` while an email change awaits confirmation.                                                                                                |

`sessions` gains `reauthAt` (last "confirm it's you") and `place` (two-letter country hint). New collection
`profileimages` (`userId` unique, `contentType`, `updatedAt`, and either `objectKey` in R2 or `data`) is removed with the user by the purge job.
See [13](13-accounts-and-security.md).

## 12. Sprint 8: quizzes, certificates, ownership (learning quality)

| Collection / field                       | Meaning                                                                                                                                                                                                                                                                                   |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lessons.kind`                           | now `video`, `reading`, `quiz` or `assignment`.                                                                                                                                                                                                                                           |
| `lessons.quiz`                           | `{passMarkPercent, maxAttempts, questions[{id, prompt, options[{id,text}], correctOptionIds[], explanation?}]}`. The answer key: staff and the grader only.                                                                                                                               |
| `lessons.assignment`                     | `{instructions, submission: text/link/either}`.                                                                                                                                                                                                                                           |
| `lessons.competencies`                   | Up to 6 short statements shown once the lesson is done.                                                                                                                                                                                                                                   |
| `courses.ownerId`                        | The instructor or staff member responsible. Unset for content-file courses. Index on `ownerId`.                                                                                                                                                                                           |
| `enrolments.competencies`                | The competencies shown when the course completed; set with `completedAt`, cleared if completion is withdrawn.                                                                                                                                                                             |
| `quizattempts`                           | One immutable row per try: `userId`, `courseId`, `lessonId`, `attemptNumber`, `idempotencyKey`, `answers[{questionId, optionIds}]`, `scorePercent`, `passed`, `incorrectQuestionIds`, `submittedAt`. Unique `(userId, lessonId, attemptNumber)` and `(userId, lessonId, idempotencyKey)`. |
| `assignmentsubmissions`                  | One row per learner and lesson: `text?`, `link?` (https), `status` (submitted, accepted, needs_revision), `feedback?`, `reviewedBy?`, `reviewedAt?`, `revision`, dates. Unique `(userId, lessonId)`.                                                                                      |
| `certificates`                           | `publicId` (22-char base64url, unique), `userId`, `courseId`, snapshots `learnerName`, `courseTitle`, `competencies`, `issuedAt`, `hidden`, `revokedAt?`, `revokedBy?`, `revokeReason?`. Unique `(userId, courseId)`.                                                                     |
| `instructoragreements`                   | `userId`, `version`, `acceptedAt`, `recordedBy`, `note?`. Unique `(userId, version)`.                                                                                                                                                                                                     |
| `users.skillLevel`, `users.learningGoal` | Optional self-assessed level (beginner/intermediate/advanced) and a goal of up to 200 characters. Private: never in public profiles.                                                                                                                                                      |
| `users.roles`                            | gains `instructor`.                                                                                                                                                                                                                                                                       |

**Invariants.** A quiz or assignment lesson is done only with a passed attempt or an accepted submission (a progress
row alone is ignored). Learner responses never contain `correctOptionIds` or `explanation` before a pass or the last
attempt. A certificate exists only for a completed enrolment.

**Purge (7.1).** `quizattempts`, `assignmentsubmissions`, `certificates` and `instructoragreements` are deleted with the
user. Quiz attempts, submissions and certificates are included in the self-service export.
See [ADR 0012](adr/0012-server-side-grading.md), [0013](adr/0013-instructor-ownership-and-agreements.md) and
[0014](adr/0014-certificates-and-public-verification.md).

## 13. Sprint 9: client delivery, case studies, group training

| Collection             | Fields (summary)                                                                                                                                                                                                                                                                                                                                             |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `clients`              | `name`, `contactName`, `email`, `phone?`, `sector?`, `sourceLeadId?` (unique sparse), `createdBy`. Staff only.                                                                                                                                                                                                                                               |
| `projects`             | `clientId`, `title`, `stage`, `status`, `closedReason?`, `sourceLeadId?` (**unique sparse: one project per lead**), `intake` (copy of the request), `scope`, `estimate`, `pricing`, `ownerId?`, `memberIds`, `internPlacementIds`, `organisationId?`, `milestones[]`, `notes[]`, `stageHistory[]`, `handoverAt?`, `reviewReminderAt?`, `review?`, `version`. |
| `project_documents`    | `projectId`, `kind` (proposal/agreement), `fileName`, `format`, `size`, `status` (draft/sent/signed), `signedAt?`, `signedByName?`, `signedOn?`, `storage` (bucket/database), `data?` (never selected by default).                                                                                                                                           |
| `review_requests`      | `projectId`, `tokenHash` (unique; the token is only in the email), `expiresAt` (TTL: removed 30 days after), `usedAt?`.                                                                                                                                                                                                                                      |
| `case_studies`         | `slug` (unique), content fields, `evidenceUrl` (https), `clientName?`, `projectId?`, `consent` (`givenBy`, `givenOn`, `method`, `reference?`, `allowsClientName`, `recordedBy`, `recordedAt`, `withdrawnAt?`), `status`, `publishedAt?`, `version`.                                                                                                          |
| `organisations`        | `name`, `contactName`, `contactEmail`, `courseSlugs`, `managerIds`, `status`.                                                                                                                                                                                                                                                                                |
| `organisation_members` | `organisationId`, `email`, `tokenHash` (unique), `status` (invited/joined/revoked/left), `expiresAt`, `userId?`, `shareProgress?`, `joinedAt?`. **Partial unique `(organisationId, email)` for invited and joined**; partial TTL deletes unanswered invitations 90 days after they expire.                                                                   |
| `leads`                | gains `sector`, `currentProcess`, `budgetBand`, `timeline`, `beyondCompetence {reason, at, by, repliedAt?}`, `projectId?`.                                                                                                                                                                                                                                   |
| `entitlements`         | `via` gains `organisation` (`sourceId` = organisation id).                                                                                                                                                                                                                                                                                                   |

**Invariants.** A project cannot enter `build` without a signed agreement. A signed document is never changed or
removed (except by erasing the whole client). A case study is public only if published, consented, not withdrawn, and
has a result and an https evidence link. An organisation report names only members who joined and chose to share.

**Retention (privacy requirements).**

| Data                     | Rule                                                                                                                                                                                                     |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Leads                    | Unchanged: deleted automatically after 24 months. Declined requests keep the internal reason until then.                                                                                                 |
| Clients, projects, files | Kept while we work together and for the period accounting and law require (**to be confirmed with counsel, F5**; no automatic expiry yet). **Erasure on request is built**: `DELETE /admin/clients/:id`. |
| Review links             | Deleted 30 days after they expire. The answer stays on the project.                                                                                                                                      |
| Case study consent       | Kept with the case study. Withdrawal sets `withdrawnAt` and unpublishes.                                                                                                                                 |
| Organisation memberships | Deleted by the account purge (7.1) and shown in the self-service export (organisation, status, sharing choice). Unanswered invitations expire on their own.                                              |

**Export and purge.** The self-service export gains `organisations`. The purge deletes `organisation_members` for the
user. Staff ids stored on projects and case studies are opaque ids that no longer resolve once an account is removed.
See [ADR 0015](adr/0015-client-delivery-pipeline.md).
