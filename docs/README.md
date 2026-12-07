# MDL documentation

**New developer? Start at [23 — Developer handoff](23-developer-handoff.md)**, then read the rest in this order.

| #   | Document                                                                   | What it answers                                                                                                                             |
| --- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 01  | [Research and gap analysis](01-research-and-gap-analysis.md)               | What does the proposal need, what is the Rwandan market like, what is unique, what are the legal limits, and what must the founders decide? |
| 02  | [High-level design](02-hld.md)                                             | What are the parts of the system, how do they fit, and what are the main flows and risks?                                                   |
| 03  | [Low-level design](03-lld.md)                                              | Data model, API conventions, authentication, frontend and referral algorithm in implementable detail                                        |
| 04  | [Security and threat model](04-security-and-threat-model.md)               | What can go wrong, what stops it, what is verified, and what is still open                                                                  |
| 05  | [Sprint plan](05-sprint-plan.md)                                           | Verified status, calendar, founder track, launch gate, risks, and what to cut first                                                         |
| 10  | [Sprint backlog](10-sprint-backlog.md)                                     | Story-level work for Sprints 4 to 7: estimates, acceptance criteria, repo review findings, growth rules                                     |
| 11  | [Social sign-in setup](11-social-sign-in-setup.md)                         | Step-by-step guide to get the keys for Google, Microsoft, GitHub, Facebook and LinkedIn, plus settings, tests and troubleshooting           |
| 12  | [Deployment](12-deployment.md)                                             | Render (API) and Vercel (website) settings, dev vs production, smoke test, troubleshooting, and keeping the three repositories in sync      |
| 13  | [Accounts, personal information and security](13-accounts-and-security.md) | What the account system does, how it maps to the founders' requirements PDF, safeguards, and known limits                                   |
| 14  | [Media storage](14-media-storage.md)                                       | How to switch on Cloudflare R2 (photos, uploaded lesson videos), check it, and move older photos                                            |
| 15  | [Security review](15-security-review.md)                                   | OWASP ASVS 5.0 Level 2 self-assessment, open findings, security decisions                                                                   |
| 16  | [GitHub controls](16-github-controls.md)                                   | Branch rules, repository security settings, credential rotation checklist                                                                   |
| 17  | [Operations](17-operations.md)                                             | Logs, alerts, backups and restore drill, keys, runbooks, load test, scan                                                                    |
| 18  | [Penetration test brief](18-pentest-brief.md)                              | Scope, rules and triage for the outside test                                                                                                |
| 19  | [Pilot and rollback runbook](19-pilot-and-rollback-runbook.md)             | Running the invitation-only cohort, reading the A/B readout, releasing and rolling back                                                     |
| 20  | [Support process](20-support-process.md)                                   | Reply target, handling steps, the public status page                                                                                        |
| 21  | [Go / no-go record](21-go-no-go.md)                                        | The signed decision the launch gate reads                                                                                                   |
| 22  | [Proposal traceability](22-proposal-traceability.md)                       | The partnership proposal checked section by section against the code, with the gaps and the stories that close them                         |
| 23  | [Developer handoff: start here](23-developer-handoff.md)                   | Where we stopped, set-up, code map, the ordered work queue, what is blocked on people, known traps                                          |
| 24  | [Work cards](24-work-cards.md)                                             | One card per queued task: why, where to start, what to do, done when                                                                        |
| 07  | [Data model](07-data-model.md)                                             | Data dictionary: collections, fields, lifecycles, invariants, data-quality rules                                                            |
| 08  | [Admin console, access and referrals](08-admin-and-referrals.md)           | Staff roles, two-step verification, access model, referral rules, admin API                                                                 |
| 09  | [Run it locally](09-local-setup.md)                                        | Clone, configure, run and click through the product on your computer                                                                        |
| 06  | [Third-party providers](06-third-party-providers.md)                       | Which email, storage, hosting, database and operations services to use, free tiers, and what each means for the data-location rule          |
| ADR | [Decision records](adr/)                                                   | Why the repo layout, referral, hosting, auth, video and toolchain choices were made                                                         |

Documents are drafts for the founders to challenge. Where a document says "to confirm" or "not verified",
it means exactly that. Change a decision by adding a new ADR, not by editing an accepted one.
