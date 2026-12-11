# ADR 0016: Cloudflare Turnstile on public forms

Status: accepted (December 2026).

## Context

Sign-up, sign-in, password-reset requests and the contact forms are open to anyone. Rate limits are per address
and generous because many Rwandan mobile users share one (CGNAT), and the honeypot only stops simple bots.

## Decision

1. The website shows a Turnstile widget and sends its token in the `X-Turnstile-Token` header. The API verifies
   it with Cloudflare before doing any work, after the rate limiter.
2. Protected: `POST /auth/register`, `/auth/login`, `/auth/password/forgot`, `/auth/verify-email/resend`, `/leads`.
3. Not protected, because each already needs something a bot does not have: the second sign-in step, password
   reset and other emailed-token links, finishing a provider sign-up, and every signed-in form.
4. Fails closed: no answer from Cloudflare means `503`, a bad token means `403`.
5. Each token is tied to its form (`action`). The visitor's IP address is not forwarded to Cloudflare.
6. Off unless configured, so local work, tests and a deploy without keys keep working. Production logs a warning.

## Switching it on

Order matters: a secret on the API with no widget on the website refuses every protected form.

1. Cloudflare > Turnstile > widget: list every hostname that serves the site (`mindsdigitallegacy.co.rw`, plus the
   `vercel.app` and `workers.dev` addresses while they are used).
2. Vercel (and the Worker's build variables): `VITE_TURNSTILE_SITE_KEY`, then redeploy.
3. Check the widget appears on `/login`.
4. Render: `TURNSTILE_SECRET_KEY`.
5. Sign in, register and send the contact form once, from an MTN and an Airtel connection.

To switch it off, remove `TURNSTILE_SECRET_KEY` first.

## Consequences

- A visitor whose network or content blocker stops `challenges.cloudflare.com` cannot use the protected forms.
- Cloudflare processes browser and network data: the privacy notice says so, and counsel should confirm it
  (with ADR-0003).
- Scripts that post to these routes (for example `load/k6.js`) need Cloudflare's test keys on the target.
