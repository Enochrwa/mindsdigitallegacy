# 19 — Pilot cohort and rollback runbook

> Status: **v0.1** · 2026-12-06 · Sprint 7 (P1, P2, P3, P8). Describes what the code does today. Anything marked
> **to confirm** is a founder decision or something not yet run on a hosted environment.

## 1. Running the pilot cohort (P2)

The pilot is invitation-only and capped, so a small real group can use the product before public launch.

| Setting (Admin > Settings > Pilot) | Meaning                                                                     | Default                      |
| ---------------------------------- | --------------------------------------------------------------------------- | ---------------------------- |
| `inviteOnly`                       | Sign-up needs a valid invitation; everyone else is offered the waiting list | off (so a fresh clone works) |
| `capacity`                         | Maximum number of invitations that can be used (1 to 5000)                  | 30                           |

Steps for a cohort of 20 to 30 learners:

1. Admin > Settings: switch `inviteOnly` on and set `capacity` (the pilot plan says 20 to 30).
2. Admin > Pilot: create invitations (one per learner), then send them. An invitation can be revoked before use.
3. Learners follow the invitation link, sign up and verify their email as usual. Anyone without an invitation
   joins the waiting list instead (the ordinary interest form; entries appear in Admin > Leads).
4. Learners send feedback from the in-product widget; staff triage it in Admin > Feedback (status and notes).
5. Daily during the pilot: review the referral review queue (Admin > Referrals) and Admin > Feedback.
6. Use Admin > Pilot > Readout for the funnel and the referral threshold comparison (section 2).

Staff permissions used: `pilot:read`, `pilot:manage`, `feedback:read`, `feedback:manage`. Every invitation and
feedback change is audited.

## 2. Reading the referral A/B result (P3)

The readout compares "invite 3" and "invite 5" (the experiment values in Settings) on the share of referrers who
unlock. It refuses to name a winner until each variant has at least **30 referrers** (`MIN_REFERRERS_PER_VARIANT`)
and reports a Wilson interval and a two-proportion p-value so a small difference is not mistaken for a result.
A pilot of 20 to 30 people will normally be too small to decide; say so in the go/no-go record rather than
choosing early. The targets in doc 10 marked "to calibrate" are placeholders until the first cohort has run.

Known limit: a course's own `unlockPolicy.threshold` value is stored but not used. The platform setting (or the
referrer's assigned experiment value) decides, and the course editor now says so. Decision: keep one
platform-wide number for the pilot; revisit per-course thresholds only after the A/B result.

## 3. Releasing and rolling back (P1)

| Step              | Where                                                                                                           |
| ----------------- | --------------------------------------------------------------------------------------------------------------- |
| Staging deploy    | `deploy.yml` on merge to `main`                                                                                 |
| Production deploy | `deploy.yml`, behind the GitHub `production` environment (required reviewers: **to confirm it is switched on**) |
| Smoke test        | `node scripts/smoke.mjs --api <API> [--web <WEB>] [--wait 420]`; runs in both workflows                         |
| Rollback          | Actions > **Rollback** > give a tag or commit and a reason                                                      |

Rollback copies the files of an earlier tag or commit into the production branch of both deployment repositories
as a **new commit** (history is kept), then smoke-tests. It uses the same approval and credential
(`DEPLOY_SYNC_TOKEN`) as a normal production deploy. It changes code only.

Before rolling back across a change to stored data (a new field, a changed state machine), check that the older
code can still read what the newer code wrote. For the schema changes made so far, older code ignores extra
fields; confirm this again for each new release. Manual fallback if Actions is unavailable: Render > Deploys >
previous deploy > Rollback; Vercel > Deployments > previous > Promote to Production (doc 12), then fix forward.

After any rollback: run the smoke test, check Admin > Overview and the status page, write what happened in the
incident log (doc 17), and fix forward in the monorepo.

## 4. Pilot bug bash (P8)

Keep a plain list during the pilot week: what happened, who, how to reproduce, severity (Sev-1 service down or
data exposed; Sev-2 a core path such as sign-in or lessons broken; Sev-3 everything else). Sev-1 and Sev-2 items
restart the "one clean pilot week" count for the launch gate. Fixes follow the Definition of Done in doc 05.

**Not yet done:** nothing in this runbook has been exercised on a hosted environment or with real learners.
