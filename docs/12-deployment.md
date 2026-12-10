# 12 — Deployment: Render (API), Vercel (website), MongoDB, and keeping three repos in sync

> Status: **v1.0** · 2026-11-20. Your live addresses at the time of writing:
> website `https://mindsdigitallegacy-sigma.vercel.app` (Vercel) · API `https://mindsdigitallegacyserver.onrender.com` (Render).
> Repositories: `Enochrwa/mindsdigitallegacy` (monorepo, source of truth), `Enochrwa/MDLBackend` (Render), `Enochrwa/MDLFrontend` (Vercel).
> I could not reach Render or Vercel from my build environment, so the steps that need your accounts are marked **you do this**
> and everything else was verified by building and testing locally (see section 11).

## 1. How the pieces fit

```
Browser ──► Vercel: the website + a forwarder for /api/* ──► Render: the API ──► MongoDB
            https://mindsdigitallegacy-sigma.vercel.app       onrender.com
```

**The browser only ever talks to the website's address.** The website forwards every `/api/...` request to the API.
Why: the website (`vercel.app`) and the API (`onrender.com`) are different sites. A sign-in cookie set by another site is
blocked or dropped by many browsers (Safari, Brave, Chrome's privacy settings), so sign-in would work on your laptop and
fail for visitors. With the forwarder the cookie belongs to the website itself and works everywhere. It also means no
CORS trouble and sign-in providers (Google, GitHub...) send people back to the website's address.

## 2. Which mode is it? (how nothing breaks in development or production)

| Where                                           | How it knows                                       | What you see to confirm                                                                                             |
| ----------------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Your laptop** (`npm run dev` / `bun run dev`) | `NODE_ENV` unset or `development`; Vite dev server | API log: `"mode":"development"`; browser console: `[mdl] mode: development; API: http://localhost:4000`             |
| **CI** (GitHub Actions)                         | `NODE_ENV` unset                                   | Build log: `[check-env] mode: development/ci`                                                                       |
| **Vercel preview** (branches, pull requests)    | `VERCEL_ENV=preview`                               | Build log: `[check-env] mode: vercel preview; API: proxied to ...`                                                  |
| **Vercel production**                           | `VERCEL_ENV=production`                            | Build log: `[check-env] mode: vercel production; API: proxied to https://mindsdigitallegacyserver.onrender.com`     |
| **Render production**                           | `NODE_ENV=production`                              | Render log: `{"mode":"production","production":true,"msg":"starting api"}` then `api listening` with `host 0.0.0.0` |

### What changes by mode (all automatic)

| Behaviour                  | Development                                                               | Production                                                                                          |
| -------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| API listening address      | `127.0.0.1` (this computer only)                                          | `0.0.0.0` (so Render can reach it)                                                                  |
| Settings validation        | Lenient: fills safe defaults                                              | **Strict: the API refuses to start** if the database, encryption key or https addresses are missing |
| Session cookie             | `mdl_sid`, works on http                                                  | `__Host-mdl_sid`, Secure, https only                                                                |
| Email                      | Printed in the API console                                                | Real provider (`EMAIL_*`), or logged as "not sent" if none                                          |
| Database                   | MongoDB or the in-memory dev server                                       | MongoDB only                                                                                        |
| Sign-in providers          | Demo buttons with the in-memory server                                    | Only providers with real keys                                                                       |
| API address in the browser | `VITE_API_BASE_URL=http://localhost:4000` (same site as `localhost:3000`) | empty: same-origin `/api` forwarded to Render                                                       |
| Content-Security-Policy    | Report-only (watch, never block)                                          | **Enforced**, scripts need a per-page nonce. `VITE_CSP_ENFORCE=false` falls back to report-only     |
| Build guard                | Passes with no setup                                                      | **Stops the build** if the API setting is missing or points at localhost                            |

## 3. Render (the API)

**Service settings** (Dashboard > your service > Settings). A ready-made `backend/render.yaml` has the same values.

| Setting               | Value                                                    |
| --------------------- | -------------------------------------------------------- |
| Repository / branch   | `Enochrwa/MDLBackend`, `main`                            |
| Runtime               | Node                                                     |
| Region                | Frankfurt (closest to Rwanda)                            |
| **Build command**     | `npm ci --include=dev --ignore-scripts && npm run build` |
| **Start command**     | `npm start`                                              |
| **Health check path** | `/api/v1/health`                                         |
| Auto-deploy           | on commit                                                |

> **Why `--include=dev`:** Render sets `NODE_ENV=production` while building, and npm then skips dev dependencies. The TypeScript
> build needs them. Without this flag the build fails with `tsc: not found`.

**Environment variables** (Settings > Environment). Items marked 🔒 are secrets: type them in Render, never in git or chat.

| Key                                                                          | Value                                                                                                                     |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `NODE_VERSION`                                                               | `24`                                                                                                                      |
| `NODE_ENV`                                                                   | `production`                                                                                                              |
| `LOG_LEVEL`                                                                  | `info`                                                                                                                    |
| `TRUST_PROXY`                                                                | `2` (Render + the website's forwarder). See section 7 to verify                                                           |
| `WEB_BASE_URL`                                                               | `https://mindsdigitallegacy-sigma.vercel.app`                                                                             |
| `CORS_ORIGINS`                                                               | `https://mindsdigitallegacy-sigma.vercel.app` (exact, no trailing slash; add a custom domain here later, comma separated) |
| `API_PUBLIC_URL`                                                             | `https://mindsdigitallegacy-sigma.vercel.app` (the **website** address: sign-in providers send people back through it)    |
| 🔒 `MONGODB_URI`                                                             | Your MongoDB connection string                                                                                            |
| 🔒 `TOTP_ENCRYPTION_KEY`                                                     | 32+ random characters: `openssl rand -base64 32`. Losing it forces every staff member to reset two-step verification      |
| `ALERT_EMAIL`                                                                | Where security and error alerts go (docs/17). Empty means they are only logged                                            |
| 🔒 `TOTP_ENCRYPTION_KEY_PREVIOUS`                                            | Only while replacing the key (docs/17 section 4.1)                                                                        |
| 🔒 `OAUTH_STATE_KEY`                                                         | 32+ random characters, needed once any sign-in provider is on                                                             |
| `EMAIL_PROVIDER`, 🔒 `EMAIL_API_KEY`, `EMAIL_FROM`                           | See docs/06. Without them no email is sent (verification links will not arrive)                                           |
| `OAUTH_*`                                                                    | Provider keys, see docs/11                                                                                                |
| `R2_ENDPOINT`, `R2_BUCKET`, 🔒 `R2_ACCESS_KEY_ID`, 🔒 `R2_SECRET_ACCESS_KEY` | Media storage, see docs/14. All four or none                                                                              |

Do **not** set `PORT` (Render provides it) or `HOST` (defaults correctly in production).

**MongoDB notes**

- Atlas: Network Access must allow Render. Render's outgoing addresses change on the free plan, so use `0.0.0.0/0` together with a strong database user password, or Render's paid static outbound addresses.
- The MongoDB cluster you use for _testing_ is fine for test data only. **Real learner data must be stored in Rwanda** until the lawyer-approved decision in ADR-0003 says otherwise (launch gate in docs/05).
- First time only, from the Render **Shell**: `npm run seed:academy` (loads the courses) and then `npm run admin:grant -- you@yourmail.com` (first admin). Both read `MONGODB_URI` from the environment.

**Free plan:** the service sleeps after 15 minutes idle, so the first visit afterwards takes up to a minute. Fine for testing; use a paid plan before launch.

## 4. Vercel (the website)

**Project settings** (Project > Settings):

| Setting                  | Value                                                                                            |
| ------------------------ | ------------------------------------------------------------------------------------------------ |
| Git repository / branch  | `Enochrwa/MDLFrontend`, `main`                                                                   |
| Framework preset         | **Other** (the committed `vercel.json` also sets `"framework": null`)                            |
| Root directory           | empty (the repository root _is_ the website)                                                     |
| Install / Build commands | Leave empty: `vercel.json` sets them (installs with the pinned Bun, builds with `npm run build`) |
| Output directory         | **empty** (delete any old `.output/public` override: the build now produces Vercel's own output) |

**Environment variables** (Settings > Environment Variables). Tick **Production AND Preview** for the first one:

| Key                 | Value                                                                                                                                                           |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `API_PROXY_TARGET`  | `https://mindsdigitallegacyserver.onrender.com` (https, no trailing slash, no path)                                                                             |
| `VITE_API_BASE_URL` | **leave unset** (setting both stops the build on purpose)                                                                                                       |
| `VITE_CSP_ENFORCE`  | leave unset (the policy is enforced). Set `false` only if the real site turns out to need something it blocks, and check the `csp report` lines in the API logs |

After saving, **Redeploy** without the build cache.

**Preview deployments** (every branch): they build, but sign-in on a preview address is refused by the API because that address is not in `CORS_ORIGINS`. Test sign-in on the production address, or add one specific preview address to `CORS_ORIGINS` temporarily.

## 5. Smoke test (5 minutes, after both are deployed)

1. `https://mindsdigitallegacyserver.onrender.com/api/v1/health` shows `{"status":"ok"}` (wait a minute if it was asleep).
2. `https://mindsdigitallegacyserver.onrender.com/api/v1/ready` shows ready (database connected). A 503 means `MONGODB_URI` or Atlas access is wrong.
3. **Through the website:** `https://mindsdigitallegacy-sigma.vercel.app/api/v1/health` shows the same. This proves the forwarder works.
4. Open the website. Home, `/courses` and `/internships` load. View source shows full HTML (server rendering works).
5. Register with a real email, confirm the verification email arrives, sign in. In browser developer tools > Application > Cookies, the cookie **`__Host-mdl_sid`** exists **on the vercel.app address**, with Secure and HttpOnly ticked.
6. Sign out and in again; refresh the page: you stay signed in.
7. Admin: sign in, open `/admin`, complete the two-step setup.

### Email delivery check (story C1)

1. Send from an address on your own domain, for example `no-reply@yourdomain`. A free-mail sender (Gmail,
   Yahoo) cannot be authenticated, and Brevo replaces it with one of its own addresses.
2. In the provider, add the domain and copy its DNS records (SPF, DKIM) to your DNS host. Add DMARC, starting
   with monitoring only: a TXT record at `_dmarc` with `v=DMARC1; p=none; rua=mailto:you@yourdomain`.
3. Set `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM` and `EMAIL_FROM_NAME` in Render (and in a local,
   uncommitted `.env` for the check).
4. Run `npm run mail:check -- you@example.com` in `backend/`, once per mailbox. Then register and reset a
   password on the live site with the same mailboxes, and fill in this table.

| Mailbox          | Verify mail arrived in | Reset mail arrived in | Date |
| ---------------- | ---------------------- | --------------------- | ---- |
| Gmail            |                        |                       |      |
| Outlook          |                        |                       |      |
| Rwandan provider |                        |                       |      |

## 6. Troubleshooting

| Symptom                                                                        | Cause                                                                                                     | Fix                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every Vercel page is **404**                                                   | Old config: the Cloudflare build output has no `index.html`, and `outputDirectory` pointed at it          | Use this branch's `vercel.json` and `vite.config.ts`; clear the Output Directory override; redeploy                                                                                                                                                 |
| Vercel build: `lockfile ... out of sync` / `npm ci` error                      | A stale `package-lock.json`                                                                               | Deleted by this sync; `vercel.json` installs with Bun and `bun.lock`                                                                                                                                                                                |
| Vercel build stops with `[check-env] ERROR`                                    | The guard doing its job                                                                                   | Read the line: it names the missing or wrong setting (usually `API_PROXY_TARGET` not set for Production/Preview)                                                                                                                                    |
| Site loads but everything says "could not load"                                | `/api` is not forwarded (404)                                                                             | `API_PROXY_TARGET` missing at build time; set it and redeploy                                                                                                                                                                                       |
| Render: "no open ports detected"                                               | API listening on `127.0.0.1`                                                                              | Fixed in code (defaults to `0.0.0.0` in production). Do not set `HOST=127.0.0.1`                                                                                                                                                                    |
| Render build: `tsc: not found`                                                 | Dev dependencies skipped                                                                                  | Build command must contain `--include=dev`                                                                                                                                                                                                          |
| Render log: `Invalid environment ...`                                          | The strict production check                                                                               | The message names the setting (database, key, https addresses)                                                                                                                                                                                      |
| Render log: `Failed to start: ... ECONNREFUSED` / `Server selection timed out` | Database unreachable                                                                                      | Check `MONGODB_URI`, Atlas user and Network Access                                                                                                                                                                                                  |
| Sign-in works on one device, not others                                        | The API is called directly from another site (`VITE_API_BASE_URL` set)                                    | Remove it; use `API_PROXY_TARGET`                                                                                                                                                                                                                   |
| Sign-in shows "not allowed" (403)                                              | The page's address is not in `CORS_ORIGINS` (custom domain, or a preview address)                         | Add the exact origin, redeploy the API                                                                                                                                                                                                              |
| Everyone hits "too many requests" together                                     | `TRUST_PROXY` too low: all visitors look like one address                                                 | Set `TRUST_PROXY=2`, see section 7                                                                                                                                                                                                                  |
| First request after quiet is very slow                                         | Render free plan sleeping                                                                                 | Paid plan, or accept for testing                                                                                                                                                                                                                    |
| No emails arrive                                                               | No `EMAIL_*` configured                                                                                   | docs/06; check the Render log for `email not sent`                                                                                                                                                                                                  |
| Sign-in provider: `redirect_uri_mismatch`                                      | `API_PUBLIC_URL` on Render is not the website address, or the provider has a different address registered | Set `API_PUBLIC_URL` to `https://mindsdigitallegacy-sigma.vercel.app` and register `https://mindsdigitallegacy-sigma.vercel.app/api/v1/auth/oauth/<provider>/callback`. The Render log prints the exact address at start-up (docs/11, section 13.1) |

## 7. Verify `TRUST_PROXY` (one minute)

Rate limits and the audit log need each visitor's real address. Two proxies sit in front of the API (Vercel's forwarder, then Render),
so `TRUST_PROXY=2`. To confirm: sign in on the website, open **Admin > Audit log**, and check that the sign-in row's address prefix
is **your own network**, not Vercel's or Render's. If it shows a Vercel or Render address, increase `TRUST_PROXY` by one; if it shows
something that is not yours and can be changed by a header, lower it by one. If the API logs the warning `TRUST_PROXY is 0 in production`,
set it.

## 8. Keeping the three repositories in sync

**The monorepo is the only place you edit.** `MDLBackend` is an exact copy of `backend/` and `MDLFrontend` an exact copy of `frontend/`.
Edits made directly in a deployment repository are overwritten by the next sync.

| Tool                                      | What it does                                                                                                                                         |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/sync-deploy-repos.sh --check`    | Compares both repositories with the monorepo at the current commit. Exit 1 and a list of differences if they are not identical. Changes nothing      |
| `scripts/sync-deploy-repos.sh --push`     | Copies the tracked files of `backend/` and `frontend/` into the two repositories and pushes (branch `main` by default; `--branch NAME` for a branch) |
| `.github/workflows/sync-deploy-repos.yml` | Runs `--push` then `--check` automatically whenever `backend/` or `frontend/` changes on `main`                                                      |

**One-time setup for the automatic sync (you do this):**

1. GitHub > Settings > Developer settings > Personal access tokens > **Fine-grained tokens** > Generate. Resource owner: you. Repository access: **only** `MDLBackend` and `MDLFrontend`. Permissions: **Contents: Read and write**. Short expiry (90 days) with a reminder.
2. In `Enochrwa/mindsdigitallegacy`: Settings > Secrets and variables > Actions > **New repository secret** named `DEPLOY_SYNC_TOKEN`, paste the token.
3. Run the workflow once (Actions > _Sync deployment repositories_ > Run workflow) and confirm both repositories show a commit "sync from monorepo ...".

Until the secret exists the workflow only shows a warning. Because the sync pushes to `main`, **Render and Vercel redeploy automatically after every merge to the monorepo `main`**.

## 9. Release routine

1. Work on a branch in the monorepo, open a pull request, wait for CI (and the Vercel preview built from the synced branch if you use one).
2. Merge to `main`. The sync workflow updates `MDLBackend` and `MDLFrontend`; Render and Vercel redeploy.
3. Run the smoke test in section 5.
4. **Rollback:** Render > Deploys > pick the previous deploy > _Rollback_. Vercel > Deployments > previous > _Promote to Production_. Then fix forward in the monorepo.

## 10. Secrets that must never be in git, chat or tickets

`MONGODB_URI`, `TOTP_ENCRYPTION_KEY`, `OAUTH_STATE_KEY`, `EMAIL_API_KEY`, all `OAUTH_*_SECRET`, `DEPLOY_SYNC_TOKEN`. If any was pasted anywhere
public, rotate it now (docs/11 section 11 has the order for sign-in keys; for the database, change the user's password in Atlas then update Render).

## 11. What was verified here, and what was not

Verified by building and testing in my environment:

- The backend builds with `npm ci --include=dev --ignore-scripts && npm run build`, and the built server starts. In production mode it listens on `0.0.0.0`, logs its mode, and fails fast and clearly when the database is unreachable (tests in `env.production.test.ts`).
- The frontend builds as Vercel would (`VERCEL=1`): static files, a server-rendering function and a route forwarding `/api/*` to the API. A build with the API setting missing, or pointing at localhost, is stopped with a clear message (tests in `deploy-check.test.ts`).
- The sync tool reports exactly the differences between the monorepo and each deployment repository.

**Not verified (I cannot reach your Render or Vercel accounts):** the live behaviour of the forwarder and cookies in your browser, the `TRUST_PROXY` value for Vercel's forwarded headers, that Bun installs from `npx` inside Vercel's build image, and Render's behaviour with `NODE_VERSION=24`. Section 5 and section 7 are the checks for these; if one fails, the troubleshooting table says what to change.

## 13. When visitors in Rwanda cannot reach `vercel.app`

**Symptom:** the deployment shows _Ready_, but the browser times out, and a VPN or phone hotspot on another operator fixes it.
Other users in Rwanda have reported that connections to Vercel's edge ranges `64.29.17.0/24` and `216.198.79.0/24` time out
([report](https://community.vercel.com/t/mtn-rwanda-cannot-reach-vercel-edge-ips-64-29-17-x-216-198-79-x-while-legacy-vercel-ips-work/48856)).
Changing the `vercel.app` name does not help.

**Confirm it** on the affected connection:

```bash
nslookup mindsdigitallegacy.vercel.app
curl -4 -v --max-time 15 -o /dev/null https://mindsdigitallegacy.vercel.app
```

**Workaround: serve the website from Cloudflare Workers** (the API stays on Render, the code is the same).
The Worker is called **`mindsdigitallegacy`**, address `https://mindsdigitallegacy.labsenoch.workers.dev`. That name is set in
`frontend/wrangler.jsonc` and pinned by a test (`src/lib/wrangler-config.test.ts`): `wrangler deploy` creates or updates the Worker
with exactly that name, so a different name publishes a second Worker instead of updating this one (that is how `mdl-web` appeared).

### 13.1 Automatic deploys from Git (the normal way)

The Worker is connected to `Enochrwa/MDLFrontend`, the synced copy of `frontend/` (section 8), so every merge to the monorepo `main`
redeploys it, exactly like Vercel. Settings in Cloudflare > Workers & Pages > `mindsdigitallegacy` > Settings > **Build**:

| Setting                 | Value                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------ |
| Git repository / branch | `Enochrwa/MDLFrontend`, `main`                                                             |
| Root directory          | empty (`/`): the repository root is the website                                            |
| Build command           | `npx --yes bun@1.4.4 install --frozen-lockfile --ignore-scripts && npm run build`          |
| Deploy command          | `npx wrangler deploy`                                                                      |
| **Build** variables     | `API_PROXY_TARGET` = `https://mindsdigitallegacyserver.onrender.com`                       |
|                         | `VITE_SITE_URL` = `https://mindsdigitallegacy.labsenoch.workers.dev` (link preview images) |

`API_PROXY_TARGET` must be a **build** variable (Settings > Build > Variables and secrets), not a runtime variable under
Settings > Variables and Secrets: the forwarder for `/api/*` is written into the site when it is built. The build guard detects
Workers Builds (`WORKERS_CI=1`) and stops with `[check-env] ERROR` if it is missing; a healthy build log shows
`[check-env] mode: cloudflare workers builds (main); API: proxied to https://mindsdigitallegacyserver.onrender.com`.

Do not edit `MDLFrontend` directly: the next sync overwrites it (section 8). Change `frontend/` in the monorepo.

### 13.2 Manual deploy from your computer (only if the Git build is broken)

```bash
cd frontend
npx wrangler@4 login
API_PROXY_TARGET=https://mindsdigitallegacyserver.onrender.com VITE_SITE_URL=https://mindsdigitallegacy.labsenoch.workers.dev NODE_ENV=production npm run deploy:cloudflare
```

Wrangler must print `Uploaded mindsdigitallegacy` and the address above. The next Git build replaces a manual deploy.

### 13.3 Render and sign-in providers (you do this once)

In Render, add `https://mindsdigitallegacy.labsenoch.workers.dev` to `CORS_ORIGINS` (comma separated). If the Workers address is
the one people use, set `WEB_BASE_URL` and `API_PUBLIC_URL` to it and register
`https://mindsdigitallegacy.labsenoch.workers.dev/api/v1/auth/oauth/<provider>/callback` with each sign-in provider
(providers accept several callback addresses, so the Vercel one can stay).

### 13.4 Notes

- Add `VITE_MEDIA_ORIGIN` as a build variable if lesson videos are stored in R2, and add the Workers address to the bucket's CORS rule.
- The free Workers plan allows 10 ms of CPU per request. If pages fail with error 1102, use the paid plan.
- **Remove the stray `mdl-web` Worker** created by the old name: Workers & Pages > `mdl-web` > Settings > Delete
  (or `npx wrangler@4 delete --name mdl-web`). Nothing points at it.

## 14. Custom domain `mindsdigitallegacy.co.rw` (Newday → Cloudflare DNS → Vercel + Render)

> Added 2026-12-10, the day the domain was registered with Newday (hanohost.net). Auto-renew is on; next due 2027-12-08.

**The trap.** Vercel's dashboard now suggests `A 216.198.79.1` and a project-specific `*.vercel-dns-0xx.com` CNAME.
Those resolve to the newer edge ranges that time out from MTN Rwanda (section 13). Use Vercel's **legacy, general
records** instead, which others on affected networks confirmed work.

### 14.1 Add the domain in Vercel

Project > Settings > **Domains** > add `mindsdigitallegacy.co.rw` and `www.mindsdigitallegacy.co.rw`. Make the bare
domain primary and set `www` to **redirect** to it (308).

### 14.2 DNS on Cloudflare (Newday only registers the domain)

1. Cloudflare > **Add a domain** > `mindsdigitallegacy.co.rw` > Free plan. If you use Newday email, make sure its `MX`
   and mail TXT records appear in Cloudflare's imported list before the next step.
2. Newday > Domains > wrench > **Nameservers** > custom > Cloudflare's two. Do not buy Newday's SSL.
3. Cloudflare > DNS > Records (delete any imported `@`/`www` records that point at Newday parking):

| Type    | Name  | Value                  | Proxy status              |
| ------- | ----- | ---------------------- | ------------------------- |
| `A`     | `@`   | `76.76.21.21`          | **DNS only** (grey cloud) |
| `CNAME` | `www` | `cname.vercel-dns.com` | **DNS only** (grey cloud) |

Grey cloud is Vercel's supported setup: Vercel issues the certificate and serves the site; Cloudflare only answers DNS.
No record is needed for Render: the browser never calls it, the website forwards `/api` to it.

**If MTN still times out on 76.76.21.21**, switch both records to **Proxied** (orange cloud). Visitors then connect to
Cloudflare's addresses, and Cloudflare reaches Vercel over its own network. When proxied: SSL/TLS mode **Full
(strict)**; turn **off** Rocket Loader and Email Address Obfuscation (both inject scripts the enforced CSP blocks); add a
Cache Rule that bypasses cache for `/api/*`; and redo the `TRUST_PROXY` check in section 7, because there is now one more
proxy in front of the API and visitors may show up as Cloudflare addresses.

Check from an MTN connection: `curl -4 -I https://mindsdigitallegacy.co.rw` answers within 15 seconds.

### 14.3 Vercel environment variables (Production only, not Preview)

| Key                 | Value                                                                    |
| ------------------- | ------------------------------------------------------------------------ |
| `API_PROXY_TARGET`  | unchanged: `https://mindsdigitallegacyserver.onrender.com`               |
| `VITE_SITE_URL`     | `https://mindsdigitallegacy.co.rw`                                       |
| `VITE_LEGACY_HOSTS` | `mindsdigitallegacy.vercel.app,mindsdigitallegacy.labsenoch.workers.dev` |

If you keep the Cloudflare Worker running, set the same two `VITE_` values as its build variables so its visitors are
sent to the domain too. Redeploy without the build cache. Visitors on an old address get a 308 to the same page on the
domain (`src/lib/canonical-host.ts`); `/api/...` is never redirected.

### 14.4 Render

`WEB_BASE_URL` and `API_PUBLIC_URL` = `https://mindsdigitallegacy.co.rw`;
`CORS_ORIGINS` = `https://mindsdigitallegacy.co.rw,https://mindsdigitallegacy.labsenoch.workers.dev,https://mindsdigitallegacy.vercel.app`.
Save and let it redeploy. Links in emails (verify, reset, invites) then use the domain.

### 14.5 Everything else that names the address

| Where                      | Change                                                                                                  |
| -------------------------- | ------------------------------------------------------------------------------------------------------- |
| Sign-in providers (doc 11) | Add `https://mindsdigitallegacy.co.rw/api/v1/auth/oauth/<provider>/callback`; Google: authorised domain |
| Email (section 5, doc 06)  | Sender `no-reply@mindsdigitallegacy.co.rw`; the provider's SPF and DKIM, plus DMARC `p=none`, in DNS    |
| R2 bucket CORS (doc 14)    | Add `https://mindsdigitallegacy.co.rw` to `AllowedOrigins` if lesson-video upload is on                 |
| GitHub > Actions variables | `PRODUCTION_WEB_URL` = the domain (uptime and deploy smoke checks)                                      |
| Google Search Console      | Verify the domain with a TXT record (also clears Google sign-in's "unverified app" screen)              |
| Videos (C9)                | `npm run videos:check`, then play an unlisted lesson on the domain                                      |

### 14.6 Check it

1. `https://mindsdigitallegacy.co.rw/api/v1/health` shows `{"status":"ok"}` on both an MTN and an Airtel connection.
2. `https://www.mindsdigitallegacy.co.rw/courses` and the vercel.app address both land on `https://mindsdigitallegacy.co.rw/courses`.
3. Register, receive the email, the link opens on the domain, sign in; the `__Host-mdl_sid` cookie is on the domain.
4. Sign in with each enabled provider, then run the section 5 smoke test.
5. After a month with no traffic on the old addresses, remove them from `CORS_ORIGINS`.
6. If MTN users still time out, check the domain still resolves to `76.76.21.21` (someone may have switched it to
   the dashboard's suggested records). The Cloudflare Worker (section 13) remains the fallback.

## 15. Official email addresses

Receiving uses **Cloudflare Email Routing** (free: each address forwards to a personal inbox). Sending from the API
uses **Brevo** (docs/06). Nobody needs a paid mailbox to start.

| Address                             | Used for                                                       | Where it appears                                   |
| ----------------------------------- | -------------------------------------------------------------- | -------------------------------------------------- |
| `no-reply@mindsdigitallegacy.co.rw` | Sender of every email the API sends. Not a mailbox             | Render `EMAIL_FROM`                                |
| `support@mindsdigitallegacy.co.rw`  | Learner and account help; replies to MDL's emails land here    | Render `EMAIL_REPLY_TO`, `/support`, doc 11        |
| `info@mindsdigitallegacy.co.rw`     | General enquiries                                              | Footer, `/contact`, legal pages (`lib/company.ts`) |
| `privacy@mindsdigitallegacy.co.rw`  | Personal-data requests (Law No. 058/2021)                      | `/privacy`                                         |
| `security@mindsdigitallegacy.co.rw` | Vulnerability reports                                          | `SECURITY.md`, `/.well-known/security.txt`         |
| `alerts@mindsdigitallegacy.co.rw`   | Security and error alerts from the API (doc 17); DMARC reports | Render `ALERT_EMAIL`                               |

### 15.1 Receive: Cloudflare Email Routing

Cloudflare > the domain > **Email** > **Email Routing** > Get started.

1. **Destination address:** add the personal inbox that should receive the mail and click the link Cloudflare emails
   to it. Routing only forwards to verified destinations.
2. **Routing rules > Create address** for `support`, `info`, `privacy`, `security` and `alerts`, each forwarding to
   that destination. Do not create `no-reply`.
3. Let Cloudflare **add the records** it proposes (three `MX` records and an SPF `TXT` on `@`). Email Routing > Status
   must show the records as configured.
4. Catch-all: leave **off** or set to **Drop**, so spam to random addresses is not forwarded.

### 15.2 Send: Brevo domain authentication

Brevo > Settings > **Senders, domains & dedicated IPs** > Domains > Add `mindsdigitallegacy.co.rw` > choose to add
the records yourself. Copy each record Brevo shows (a `brevo-code` TXT, the DKIM records, DMARC) into Cloudflare >
DNS exactly, **DNS only**. Then add sender `no-reply@mindsdigitallegacy.co.rw`, name `Minds Digital Legacy`.

- **One SPF record only.** A domain with two `v=spf1` TXT records fails SPF entirely. If Brevo asks for an SPF
  include, edit Cloudflare's existing record into one, for example
  `v=spf1 include:_spf.mx.cloudflare.net include:spf.brevo.com ~all` (use the include Brevo shows).
- **DMARC** (if Brevo's record is not already there): TXT `_dmarc` =
  `v=DMARC1; p=none; rua=mailto:alerts@mindsdigitallegacy.co.rw`. Move to `p=quarantine` after a few clean weeks.
- Brevo > Domains must show the domain **Authenticated** before real sending.

### 15.3 Render

`EMAIL_PROVIDER=brevo`, 🔒 `EMAIL_API_KEY` (Brevo > SMTP & API > API keys), `EMAIL_FROM=no-reply@mindsdigitallegacy.co.rw`,
`EMAIL_FROM_NAME=Minds Digital Legacy`, `EMAIL_REPLY_TO=support@mindsdigitallegacy.co.rw`,
`ALERT_EMAIL=alerts@mindsdigitallegacy.co.rw`. Save and deploy, then run the section 5 delivery check
(`npm run mail:check -- you@gmail.com` from the Render Shell) for Gmail, Outlook and a Rwandan mailbox.

### 15.4 Replying as support@ (optional)

Forwarded mail arrives in the personal inbox. To answer as `support@` rather than the personal address, add it in
Gmail > Settings > Accounts > **Send mail as**, with Brevo's SMTP relay (Brevo > SMTP & API > SMTP: server, port
587, login and an SMTP key).
