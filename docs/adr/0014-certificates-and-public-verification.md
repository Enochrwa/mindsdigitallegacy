# ADR 0014: Certificates of completion and the public verification page

Status: accepted (December 2026). Sprint 8, L4.

## Context

The corporate page and the proposal promise recognition of completed training. Wording about what a certificate may
claim waits for the lawyer (F5). The mechanism must not leak personal data or let people guess certificates.

## Decision

1. **Issued on request, only for a completed course.** `POST /courses/:slug/certificate` checks that the enrolment is
   `completed` under the ADR 0012 rule. It is idempotent: a learner holds at most one certificate per course (unique
   index). A revoked certificate is never reissued.
2. **Unguessable public id.** 16 random bytes, base64url (22 characters, 128 bits). It is the only identifier outside
   the server; internal ids never leave it.
3. **Facts only.** The record snapshots the learner's display name, the course title and the competencies at issue time.
4. **Public page shows the minimum.** `GET /api/v1/certificates/:id` returns `valid`, the name, the course, the issue
   **day** and the competencies. No email, no account id, no time. The response is never cached, so a revocation shows
   at once; the route has its own rate limit.
5. **One neutral answer.** Unknown, malformed, hidden and revoked ids all return the same `404`
   `CERTIFICATE_NOT_VERIFIED` with the same message (tested for equality), so the page never says which it was.
6. **The learner controls the page.** They can hide the public page (`PUT /certificates/:id/visibility`); the owner
   still sees it. Staff with `certificates:manage` (admin) can revoke with a reason; support can read.
7. **Audit.** `certificate.issue`, `certificate.visibility` and `admin.certificate.revoke`.
8. **Personal data.** Certificates are in the self-service export (verification id, course, date) and deleted by the
   account purge, after which the public page answers like an unknown id.
9. **Printing** uses the browser (print or save as PDF) with a print stylesheet; the site header and footer are hidden.

## Consequences

- The certificate carries no claim beyond completion of an MDL course, until the lawyer decides otherwise (F5).
- Group certificates for organisations arrive with B7.
