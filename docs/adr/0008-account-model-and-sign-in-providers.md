# ADR-0008: Account model, re-authentication and sign-in providers

- Status: Accepted
- Date: 2026-12-03

## Context

The founders' Account, Personal Information & Security Requirements ask for a richer account (username, country,
categories, privacy controls, a security centre) and say sign-in should offer **Google and GitHub only**.

## Decision

1. **Providers.** Keep all five providers already built (Google, Microsoft, GitHub, Facebook, LinkedIn). This was chosen
   by the product owner over the PDF's "Google and GitHub only". A provider appears only when its keys are set, so
   configuring only Google and GitHub gives the PDF's behaviour with no code change. GitHub now uses PKCE.
2. **Categories are not roles.** What a person says they are is stored in `categories` and grants nothing. Permissions
   stay in server-held `roles`.
3. **Re-authentication** is a 10-minute window recorded on the session (`reauthAt`), set at sign-in or by a confirm
   step. Sensitive routes answer `REAUTH_REQUIRED`; the web app asks and retries.
4. **Two-step verification** for any account is a login step (a one-time token, then a code) for non-staff. Staff keep
   the admin-console step.
5. **Email change** lives on the user (`pendingEmail`, token hash) rather than in the token table, so one request
   supersedes the last and the swap is atomic.
6. **Photos** are stored in their own collection and served through profile visibility.

## Consequences

- New required sign-up fields changed the register and provider-completion APIs; existing accounts are unaffected and
  are prompted to complete their profile.
- Provider sign-in for an account with two-step verification now also asks for MDL's code (token in the URL fragment, then `POST /auth/login/mfa`); see doc 13.
- Reverting to Google and GitHub only is a configuration change, not a code change.
