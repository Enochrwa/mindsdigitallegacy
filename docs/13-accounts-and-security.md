# 13. Accounts, personal information and security

Implements the founders' _Account, Personal Information & Security Requirements_ (MDL PDF). This page says what
was built, where it lives, how it maps to the PDF, and what is deliberately **not** done.

## 1. What a person can do

| Area                    | What they can do                                                                                                                                                                                                                                                                                                 | Where (web)                      |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Sign up                 | Name, **username**, email, password, **country**, **what brings them** (several allowed), age group, accept Terms and Privacy. Optional: phone, organization, city, invite code. Email is verified.                                                                                                              | `/register`, `/auth/complete`    |
| Personal information    | Edit name, username, phone, country, language, time zone, city, organization, bio, skills, interests, categories. Upload or remove a profile photo.                                                                                                                                                              | `/account` → Profile             |
| Privacy                 | Profile visible to public / signed-in members / only me. Discoverable in member search. Show online status. Choose which optional fields appear (email and phone are **off** by default).                                                                                                                        | `/account` → Privacy             |
| Notifications           | Email, in-app, push (off by default), news and offers. **Security alerts are always on.**                                                                                                                                                                                                                        | `/account` → Privacy             |
| Password                | Change it (needs the current one), or **add** one to an account that signs in with a provider. Other devices are signed out.                                                                                                                                                                                     | `/account` → Security            |
| Email                   | Request a change. The **new** address must confirm by link; the **old** address is told at once and again when it changes.                                                                                                                                                                                       | `/account` → Security            |
| Two-step verification   | Authenticator app (TOTP) set up by scanning a QR code (or typing a setup key) plus 10 one-time recovery codes (copy, download, print). Asked at sign-in, also after a provider sign-in. Codes may be typed with spaces ("123 456"). Turning it off, or making new codes, needs a code. Staff cannot turn it off. | `/account` → Security            |
| Sign-in methods         | Connect or disconnect any switched-on provider (Google, Microsoft, GitHub, Facebook, LinkedIn). Never removes the last way in. Needs a recent sign-in.                                                                                                                                                           | `/account` → Security            |
| Devices                 | See each signed-in device (browser and OS, approximate country, network, last active), sign one out, sign out the others, or everywhere.                                                                                                                                                                         | `/account` → Security            |
| Security activity       | Their own sign-ins, failed attempts, password/email/two-step/device changes. A banner counts failed sign-ins in the last 24 h.                                                                                                                                                                                   | `/account` → Security            |
| Your data               | Download a copy; **deactivate** (hide and sign out; signing in reactivates); **delete** (shows what is removed and kept, and the grace period first).                                                                                                                                                            | `/account` → Your data           |
| Members                 | Search discoverable members and open a profile, exactly as its owner allows.                                                                                                                                                                                                                                     | `/members`, `/members/:username` |
| Cookies, Terms, Privacy | A cookie preference centre in the footer (optional cookies default **off**; none are set today), a draft Terms page, and an updated Privacy notice.                                                                                                                                                              | footer, `/terms`, `/privacy`     |

## 2. Requirement traceability

| PDF section                                        | Status      | Notes                                                                                                                                                                                                                                                                |
| -------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2 Registration, minimal required fields            | Done        | Required exactly as listed. Optional fields sit behind "More about you". No date of birth: age group only, guardian flow unchanged.                                                                                                                                  |
| 2 Account categories (multi-select)                | Done        | Individual, Learner, Professional, Instructor or mentor, Organization representative, Client, Other. **Self-described, never a permission.** Access comes only from `roles`, which only staff change.                                                                |
| 3 Google and GitHub OAuth, PKCE, state, issuer     | Done        | Authorization Code + PKCE (S256) for Google, Microsoft and **GitHub**; state and nonce; ID-token issuer/audience checked; minimum scopes; secrets server-side; no provider tokens stored.                                                                            |
| 3 "Google and GitHub only"                         | **Differs** | The founders chose to keep Microsoft, Facebook and LinkedIn as well (see [ADR-0008](adr/0008-account-model-and-sign-in-providers.md)). Each shows only when its keys are set; leaving them unset gives the PDF's Google + GitHub-only behaviour with no code change. |
| 3 Link/unlink, no auto-merge by email              | Done        | Linking is a deliberate, signed-in, recently-confirmed action; same-email accounts are never merged automatically.                                                                                                                                                   |
| 3 OAuth-only users can add a password              | Done        | `POST /users/me/password` without a current password, after a recent sign-in.                                                                                                                                                                                        |
| 4 Personal Information page                        | Done        | All listed fields. Email change verified, both addresses notified, re-authentication required.                                                                                                                                                                       |
| 4 Visibility, discovery, online status             | Done        | Public / members / private; email and phone private by default; learners under 16 are kept private.                                                                                                                                                                  |
| 4 Progressive profiling                            | Done        | Little at sign-up; the account page asks legacy accounts to complete a few fields; later programmes can ask more.                                                                                                                                                    |
| 5 Password rules                                   | Done        | Long passphrases; common, breached and site-related words blocked (doc 15 section 3); Argon2id; never logged.                                                                                                                                                        |
| 5 Recovery                                         | Done        | Already in place (short-lived single-use tokens, rate limits, no account enumeration); a reset now also emails a notice.                                                                                                                                             |
| 5 MFA: TOTP + recovery codes                       | Done        | For everyone. Passkeys/WebAuthn remain a future step, as the PDF says.                                                                                                                                                                                               |
| 5 Sessions and devices                             | Done        | Secure HttpOnly SameSite cookies, rotation, expiry, server-side invalidation (existing) plus the device list and sign-out controls.                                                                                                                                  |
| 5 Security activity and alerts                     | Done        | Feed from the audit log, limited to the owner's own security events. Emails for password, email, two-step, provider and device changes.                                                                                                                              |
| 6 Notifications, security separated from marketing | Done        | Security alerts cannot be disabled.                                                                                                                                                                                                                                  |
| 6 Cookie preference centre                         | Done        | Footer link. Nothing optional is set yet; the stored choice (`allows()`) is the gate any future tool must check.                                                                                                                                                     |
| 6 Data export, deactivation, deletion              | Done        | Deletion shows removed/kept/timeline first, signs out everywhere and disconnects provider links.                                                                                                                                                                     |
| 6 Privacy Notice, Rwanda law, legal review         | Partly      | Notice updated for the new data. **Still a draft: a Rwandan lawyer must review the Privacy Notice and the new Terms.**                                                                                                                                               |
| 7 Backend safeguards                               | Done        | See section 4. Mass assignment blocked by strict schemas; every rule enforced on the server.                                                                                                                                                                         |
| 7 Profile images: size/type, safe storage, scan    | Partly      | Size, type by **file signature**, separate storage, `nosniff`, visibility-gated. **No malware scanning** (see section 5).                                                                                                                                            |
| 8 Roles and access                                 | Existing    | Unchanged: permissions come from server-held roles. Staff must keep MFA on.                                                                                                                                                                                          |

## 3. How it works

### Re-authentication ("confirm it's you")

Sensitive routes need proof within the last 10 minutes: a sign-in, or `POST /users/me/reauth`. Otherwise they answer
`403 REAUTH_REQUIRED` and the web app asks for the password (or an authenticator code, or sends a provider-only
person to sign in again). It guards: email change, adding a password to a social account, setting up or changing
two-step verification, connecting/disconnecting a provider, and deactivation. Changing an existing password and deleting
the account use the current password directly. Wrong passwords here count towards the normal lock-out.

### Two-step sign-in

If a (non-staff) account has two-step verification, `POST /auth/login` returns `{status:"mfa_required", mfaToken}` and no
session. `POST /auth/login/mfa` takes the token (5 minutes, spent only on success) and a code. The failure counter is
**not** reset at the password step, so a stolen password cannot be reused to reset code guesses. TOTP steps cannot be
replayed; each recovery code works once. Staff keep their existing admin-console second step.

**Three ways to pass the second step** (all share the same 5-wrong-attempts / 15-minute lock-out):

1. **Authenticator app**: the 6-digit TOTP code. A code that was already accepted answers `400 CODE_ALREADY_USED`
   ("wait for the next code") and is not counted as a wrong guess.
2. **Recovery code**: one of the 10 single-use codes. Look-alikes are read as the letters they stand for (0 as O, 1 as I,
   8 as B; the codes themselves only use A-Z and 2-7), so a code copied from a printout still works.
3. **Email code**: `POST /auth/login/mfa/email {mfaToken}` emails a 6-digit code to the verified address (response:
   `{status:"sent", sentTo:"a•••@example.rw"}`). Then `POST /auth/login/mfa {mfaToken, code, method:"email"}`. The code
   works once, for 10 minutes; a new one can be requested once a minute and the route is capped at 5 per 15 minutes per
   address. Only the hash (including the account id) is stored. Not offered to staff, whose second step is the
   authenticator at the admin console.

`GET /users/me/mfa` lists the methods and which are available; the sign-in page shows them as three tabs.

### Email change

`pendingEmail` on the user holds the new address and a **hash** of the one link token (24 h). A newer request replaces
it, cancelling clears it, and the change is applied atomically by token hash. If the new address already has an account,
the answer is identical and that owner gets the usual "already registered" email, so the endpoint reveals nothing.

### Profile visibility

`GET /profiles/:username` and `GET /profiles?q=` build an allow-listed view (name, username, country, categories, plus
fields the owner chose to show). No roles, age group, consent, security or contact details unless shown. "Hidden" and
"missing" give the same 404. Photos are served by `GET /profiles/:username/avatar` under the same rule.

## 4. Safeguards worth knowing

- **Strict request schemas** everywhere; roles, email, consent and age cannot be set through the profile route.
- **Free text** is trimmed and stripped of control characters and angle brackets; names are length-limited.
- **Usernames**: 3-30 characters, lower-cased, unique (partial unique index, so older accounts without one are fine),
  reserved names such as `admin` and `support` refused.
- **Countries** come from an explicit ISO list (plus XK), not from browser data that includes retired codes.
- **Audit**: new actions are recorded with field **names** only, never values.
- **Photos**: PNG/JPEG/WebP, 256 KB, signature must match the declared type; SVG and everything else refused.

## 5. Known limits and next steps

1. **No malware scanning** of photos. The PDF says "where feasible"; it is not feasible without a scanning service.
   The signature check, size cap, separate storage and `nosniff` limit the risk. Add a scanner (see doc 06) before
   accepting any other file type.
2. **Approximate location** uses a country hint some hosts add (Cloudflare, Vercel, CloudFront). Without one the
   device list shows the coarse network only. No IP-geolocation database is bundled.
3. **Provider sign-in and two-step**: a connected-account sign-in for someone with two-step verification does not open a
   session; the web app asks for the authenticator (or recovery) code first, exactly like a password sign-in. Staff pass
   their second step at the admin console.
4. **Staff two-step stays in the admin console**; password sign-in does not ask staff for a code first.
5. **Photos** live in a private R2 bucket when the `R2_*` settings are present, otherwise in MongoDB (docs/14, ADR-0009).
   Storing them outside Rwanda needs legal confirmation.
6. **Passkeys/WebAuthn**: future, as the PDF notes.
7. **Legal review** of the Privacy Notice and Terms by a Rwandan lawyer, and the NCSA registration, are still open.
8. **Existing accounts** have no username or country; they keep working and are asked to complete their profile.
