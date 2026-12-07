# 20 — Support process and status page

> Status: **v0.1** · 2026-12-06 · Sprint 7 (P5). The numbers below are the values compiled into the Help page
> (`frontend/src/lib/support.ts`). They are **proposed** and must be confirmed by the founders (launch gate item).

## Promise to learners

|             |                                                                                  |
| ----------- | -------------------------------------------------------------------------------- |
| First reply | Within **2 working days** (`SUPPORT.firstReplyWorkingDays`)                      |
| Hours       | Monday to Friday, Kigali time (`SUPPORT.hours`)                                  |
| Where       | The Help page (`/support`), the in-product feedback widget, and the contact form |

If you change the target, change `support.ts` only: the page, this document and the launch check read from it.

## Handling

1. One shared inbox. Proposed owner Founder B with Founder A as backup (**to confirm**). Check it at least once each working day.
2. Reply within the target. If an answer needs a day or more, send a short holding reply that says so.
3. Classify: **account access** (verification mail, reset, two-step recovery), **learning** (lessons, referrals,
   unlock codes), **internships**, **privacy request** (export, deletion, correction), **bug**, **other**.
4. Privacy requests are handled under Law No. 058/2021; the in-account export and delete tools cover most of them.
   Never ask a person for their password, recovery codes or authenticator codes.
5. Bugs go to the pilot bug list (doc 19 section 4) with a severity. Possible personal-data exposure is a security
   incident: follow doc 17, including the 48-hour NCSA notification clock.

Macros to write before launch (text is a founder task): verification mail not arriving, password reset, lost
authenticator (staff accounts use recovery codes; learners use the email sign-in code), referral not counted
(explain that same-mailbox `+tags`, disposable domains and own accounts do not count), guardian consent pending.

## Public status page

`/status` calls the public `GET /api/v1/status` endpoint and shows one of three states: **operational**,
**degraded** (API answered with a problem), or **unreachable** (no answer; the API or the visitor's network is
down). The page states which and tells learners nothing already done is lost. It is a live check, not a history;
`uptime.yml` and the alerts in doc 17 are what notify the founders.
