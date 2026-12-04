# 17. Operations: monitoring, backups, keys and runbooks

Stories H8, H9, H7 and H10. Keep this document correct: a runbook that is out of date is worse than none.

## 1. Logs and where they go

| Source                      | What is recorded                                                        | Where                 | Who can read it                 | Kept for                                               |
| --------------------------- | ----------------------------------------------------------------------- | --------------------- | ------------------------------- | ------------------------------------------------------ |
| API request log (JSON, UTC) | Method, path without query, status, request id. Never headers or bodies | Render logs           | People with Render access       | Set by the Render plan (short)                         |
| API warnings and errors     | Refused access, rate limits, scrubbed errors, alerts, CSP reports       | Same                  | Same                            | Same                                                   |
| Audit log                   | Who did what, outcome, request id, shortened IP                         | MongoDB `auditevents` | Staff with the audit permission | Until a retention period is decided (founder decision) |
| Website server              | Platform request logs                                                   | Vercel                | People with Vercel access       | Set by the plan                                        |

Errors are scrubbed of email addresses, long secrets and connection-string passwords (`core/logSafety.ts`). There is
no third-party error tracker: it would be one more place for personal data to go. Find an error by its request id,
which every API error response carries.

## 2. Alerts

Set `ALERT_EMAIL`. The API checks every five minutes and emails a rule name and a count, never personal data.

| Rule                 | Raised when                           | First thing to do                                              |
| -------------------- | ------------------------------------- | -------------------------------------------------------------- |
| `admin-mfa-failures` | 5 wrong staff codes in 15 min         | Audit log, filter `admin.mfa.failure`. If not you: section 5.3 |
| `sign-in-failures`   | 50 failed sign-ins in 15 min          | Look for one address range; section 5.3                        |
| `session-reuse`      | A replaced session token was used     | The sessions were already ended. Tell the person; section 5.3  |
| `role-change`        | A role or staff second factor changed | Confirm with the other founder                                 |
| `data-export`        | A console export ran                  | Confirm who and why                                            |
| `server-errors`      | 5 server errors in 15 min             | Logs; `/api/v1/ready`; roll back                               |

Alerts need the API running. **Uptime** is watched from outside: `.github/workflows/uptime.yml` (hourly, set the two
variables), plus an uptime service on `/api/v1/ready` every five minutes for faster notice.

## 3. Backups

**Target:** lose at most 24 hours of data (daily backup); be back within 4 hours. These are proposals until the founders accept them.

Where: a machine and disk **in Rwanda** (ADR-0003). The database host's own snapshots are welcome in addition, not instead.

1. Make a key pair on a computer that is not the backup machine: `gpg --quick-generate-key backups@yourdomain`. Export the
   public key to the backup machine. Keep the private key and its passphrase in two places the founders control.
2. Install MongoDB Database Tools and GnuPG on the backup machine.
3. Run daily from cron, with a database user that can only read:
   `MONGODB_URI=... BACKUP_DIR=/srv/mdl-backups BACKUP_GPG_RECIPIENT=backups@yourdomain backend/ops/backup.sh`
4. Copy the newest file to a second disk in Rwanda. Alert yourself when the job fails or the newest file is over 26 hours old.
5. Profile photos in R2 are **not** in this backup; copy the bucket separately if photos matter, or accept their loss.
6. A restored backup brings back accounts deleted since it was made: run `npm run purge:accounts` and re-apply deletions
   recorded after the backup date.

Backups are deleted after `BACKUP_KEEP_DAYS` (35), so erased data leaves them within that time.

### Restore (drill every quarter)

```
RESTORE_URI=... SOURCE_DB=mdl TARGET_DB=mdl_restore_YYYYMMDD backend/ops/restore.sh backup-file
RESTORE_URI=... node backend/ops/compare.mjs mdl mdl_restore_YYYYMMDD
```

The script refuses to overwrite existing documents. To serve from the restored database, point `MONGODB_URI` at it and
check `/api/v1/ready`, a sign-in, and a staff second factor (this needs the same `TOTP_ENCRYPTION_KEY`).

| Date       | Data                                                          | Backup time | Restore time | Result                                                                               | By                      |
| ---------- | ------------------------------------------------------------- | ----------- | ------------ | ------------------------------------------------------------------------------------ | ----------------------- |
| 2026-12-04 | Synthetic, local MongoDB 8.3: 55 025 documents, 8 collections | 0.1 s       | 0.5 s        | Counts and index counts matched; a second restore into the same database was refused | Claude (scripted drill) |
|            | **Production data into a clean environment: still to do**     |             |              |                                                                                      | Founder                 |

The first row proves the scripts work. It says nothing about how long a real restore over a network will take.

## 4. Keys and secrets

| Secret                              | Protects                                               | Used by         | If it leaks                                           | Rotate                                |
| ----------------------------------- | ------------------------------------------------------ | --------------- | ----------------------------------------------------- | ------------------------------------- |
| `TOTP_ENCRYPTION_KEY` (AES-256-GCM) | Authenticator secrets; also keys the rate-limit hashes | API             | With a database copy, second factors can be generated | 4.1                                   |
| `OAUTH_STATE_KEY`                   | Sealed sign-in state                                   | API             | Forged sign-in state                                  | Replace; sign-ins in progress restart |
| `MONGODB_URI` password              | All data                                               | API, backup job | Full data access                                      | New user, switch, delete old          |
| `EMAIL_API_KEY`                     | Sending mail as you                                    | API             | Phishing from your domain                             | New key at provider, delete old       |
| `R2_*`                              | Profile photos                                         | API             | Read or delete photos                                 | New token limited to the bucket       |
| OAuth client secrets                | Provider sign-in                                       | API             | Impersonating the app                                 | New secret in each console            |
| Backup private key                  | Every backup                                           | Restore only    | All history readable                                  | New pair; old backups age out         |

Passwords are argon2id hashes. Sessions and link tokens are random values stored only as hashes, so there is no
session-signing secret to rotate; to sign everyone out, delete the documents in the `sessions` collection.

Rotate service credentials every six months and whenever someone with access leaves.

### 4.1 Replacing `TOTP_ENCRYPTION_KEY`

1. Make a new random value of at least 32 characters (`openssl rand -base64 48`).
2. In the host, set `TOTP_ENCRYPTION_KEY_PREVIOUS` to the old value and `TOTP_ENCRYPTION_KEY` to the new one; deploy.
   Both old and new secrets open.
3. Run `npm run keys:rotate` with the same variables. It must report `"failed":0`.
4. Run it again: `"resealed":0`. Remove `TOTP_ENCRYPTION_KEY_PREVIOUS`; deploy.

Keep the old key as long as backups made with it exist: a restore needs it.

## 5. Runbooks

### 5.1 Incident response and the 48-hour clock

1. **Write down the time you became aware.** The 48-hour clock to notify the National Cyber Security Authority (NCSA)
   starts then (Law 058/2021; confirm the exact duty with counsel).
2. One founder leads and keeps a timeline; the other acts.
3. Contain within the hour: end sessions, rotate the exposed secret, close registration in console settings, block or roll back.
4. Preserve evidence: export the audit log and platform logs **now**, because platforms keep logs only briefly.
5. Scope: which data, whose, how many, since when.
6. Notify NCSA within 48 hours with what is known; add to it later. Tell affected people (and guardians of under-16s) in
   plain language if the risk to them is high.
7. Within a week: fix, add a test, write up what happened without blame.

NCSA contact: ______ · Lawyer: ______ · Hosting support: ______ (founders fill in **before** they are needed)

### 5.2 Leaked secret

1. Rotate it first (table in section 4), then remove it from where it leaked. Deleting a message or commit is not rotation.
2. Check the provider's own logs for use you do not recognise.
3. If personal data could have been reached, follow 5.1.

### 5.3 Account takeover

1. Console, Users: suspend the account (ends its sessions).
2. Check its audit entries for password, email, second-factor and provider changes.
3. Confirm the owner through something the attacker cannot control: the original email address in the audit trail, a call
   to a number already on file, or in person. For a child, through the guardian.
4. Undo the changes, unsuspend, send a password reset. For staff: reset the second factor only after this check, with the
   other founder.

### 5.4 Lost second factor

Recovery code first. Otherwise the identity check in 5.3 step 3, then a reset recorded in the console.

### 5.5 End every session

In the database: `db.sessions.deleteMany({})`. Everyone signs in again.

## 6. Load test (story H10)

`load/k6.js` exercises registration, a lesson and referral visits with pass thresholds. Run it from
`load-test.yml` or locally against `npm run dev:memory`. On staging set `EMAIL_PROVIDER=log`,
`RATE_LIMIT_AUTH_PER_15MIN` and `RATE_LIMIT_GENERAL_PER_MINUTE` high enough for the rates in the script, use a
throwaway database, and create one referral code to pass as `REFERRAL` if attribution should be exercised.

Local result, 2026-12-04, in-memory dev server: 912 requests, no failures, all thresholds met. This only shows the script
works; it is **not** a capacity figure. Record the first staging run here: ______

## 7. ZAP baseline (story H7)

`zap.yml` runs a passive scan of staging every night once `STAGING_URL` is set; it fails on any finding not listed in
`.zap/rules.tsv`. Expect to triage on the first run. For each finding: fix it, or add a line to the rules file and a row
here. **It has not run yet: there is no staging site.**

| Date | Rule | Decision | Reason | By  |
| ---- | ---- | -------- | ------ | --- |
