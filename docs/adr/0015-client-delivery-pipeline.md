# ADR 0015: Client delivery pipeline, case studies and group training

Status: accepted (December 2026). Sprint 9, B1 to B7.

## Context

Proposal section 7 describes seven steps from first request to review, section 11 says specialist work goes to
qualified partners or is declined, and the corporate offer promises certificates and progress reports for a group.
Before Sprint 9 a service request was a lead that expired (24 months) and nothing recorded what happened after. The
new data is more sensitive than a lead (money, signed agreements, other people's learning), and some of it is shown
publicly, so the rules below are what keep it safe.

## Decision

### Pipeline (B1, B2)

1. **Stages:** `intake, assessment, design, agreement, build, handover, support, closed`. A project moves one step at
   a time and may step back only before the agreement. `closed` is final (a closed project is never reopened; a new
   request starts a new project) and needs a reason. Closing as `completed` needs handover first. All of it is in
   `projects.rules.ts` as pure functions with a test over every stage pair.
2. **Gates.** The agreement stage needs a written scope and a quoted price. **The build needs a signed agreement**
   (a document of kind `agreement` in status `signed`; a signed proposal does not count).
3. **Converting a lead is idempotent.** One project per lead, enforced by a unique sparse index on
   `projects.sourceLeadId`, so two clicks (or two tabs) give one project. A client already known by email is reused,
   not duplicated.
4. **The project owns a copy of the intake** (service, sector, current process, budget band, timeline, message). The
   lead still expires on its own retention clock; the project and client are not tied to it.
5. **Edits are optimistic.** Every save carries the `version` the form loaded; a stale form gets `409
STALE_VERSION` instead of overwriting a newer change. Stage moves are compare-and-set on the stage seen.
6. **Money** is whole Rwandan francs. Expected profit or loss is computed on the server (`quoted price - internal
cost`), as are the payment totals, so the screen and the export cannot disagree. Payment milestones may not exceed
   the quoted price.
7. **Permissions.** New: `projects:read`, `projects:manage`, `casestudies:manage`, `organisations:read`,
   `organisations:manage`. Admin has all. **Support has none of the project permissions** (it handles leads but not
   client money or contracts). Editor gets `casestudies:manage` only. Converting a lead needs `projects:manage` and
   `leads:write`.

### Beyond our competence (B4)

8. Staff close a service request with an internal reason. The sender gets **one fixed reply that never repeats the
   reason**. The decision is recorded atomically and the reply is claimed atomically, so a repeat click records and
   sends nothing new. A converted request cannot be declined and a declined one cannot be converted.

### Agreements and files (B3)

9. Documents are PDF or Word, up to `PROJECT_DOCUMENT_MAX_MB` (5). The file type is decided from the **first bytes**,
   not from the browser's claim, and the stored name is reduced to safe characters. Upload is a raw-body route mounted
   **before** the JSON-only parser; the session, the fresh second factor and `projects:manage` are checked first, so
   an anonymous request never has its body read. Downloads are `attachment` with `nosniff` and `no-store`.
10. Bytes go to the private bucket when one is configured, otherwise into the database (`storage` says which). Status
    is `draft -> sent -> signed`, a sent one may go back to draft, a **signed document is never changed or removed**.

### Reviews (B6)

11. After handover staff send the client a **one-time link** (`/review/<token>`): 32 random bytes, only the SHA-256 is
    stored, valid 14 days, spent by the first answer (atomic), and a newer request retires older ones. Unknown, used and
    expired links answer identically. The link needs no session (it is the credential) and sets `noindex` and
    `no-referrer`.
12. The owner is reminded **once**, `PROJECT_REVIEW_REMINDER_DAYS` after handover, by a housekeeping job that claims
    each project atomically, so running it twice sends one mail. No reminder if the client already answered.

### Case studies (B5)

13. **Nothing is public without consent on record** (who, when, how, whether the name may be shown). Publishing also
    needs a result and an https evidence link. The public response is an **allow-list** (`publicView`), not a filtered
    copy: consent details, project link, client data and staff ids cannot leak by being added to the record later. The
    client's name appears only if the consent allows it. **Withdrawing consent unpublishes at once and cannot be
    undone**: a new case study is needed if the client agrees again.

### Group training (B7)

14. An **organisation** has courses, managers and invitation-only members. Each invitation is a personal one-time link
    for one email address; a signed-in account with another address gets the same "not found" as a bad link.
15. **Consent decides what is seen.** The learner chooses at joining (explicit yes or no, no default) and can change it
    any time. The report lists by name **only members who said yes**; everyone else is a count and is excluded from
    every other figure (so a total cannot reveal what someone who declined did). Data about members who did not share is
    never even read. Staff see exactly the same report as the managers, not more. Certificate public ids are never
    included (they would bypass "hidden").
16. A manager reads only organisations they are listed on; every other case returns `404`. Members get course access
    through a new `organisation` entitlement (`sourceId` = the organisation), so leaving or being removed takes back only
    that group's access.

### Personal data (privacy requirements)

17. New personal data and where each rule lives: docs/07-data-model.md section 13. **Erasure on request** is built:
    `DELETE /admin/clients/:id` removes the client, their projects, documents (and bucket files), notes and review
    links, and is refused while a published case study uses their work. Memberships are in the self-service export and
    deleted by the account purge. The privacy notice names every new kind of data (lawyer review F5 is still pending).

## Consequences

- Client records have no automatic expiry yet. The privacy notice says the period is "to be confirmed with counsel";
  until then staff erase on request. A retention job should be added once counsel sets the period.
- The frontend total bundle budget was raised from 520 to 560 KB (measured 546.8) for the staff screens, which are
  separate route chunks. The largest-chunk and CSS limits are unchanged.
- Sprint 10 reads project notes of kind `issue` and the review results.
