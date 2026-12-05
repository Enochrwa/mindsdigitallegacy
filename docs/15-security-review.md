# 15. Security review: OWASP ASVS 5.0, Levels 1 and 2

Reviewed 4 December 2026 against the code on branch `sprint-5b-6-completion` (story H6). This is a **self-assessment**, not a certification or a penetration test: the person who wrote much of the code also assessed it. Requirement texts are not copied; look them up by number in [ASVS 5.0.0](https://github.com/OWASP/ASVS/tree/v5.0.0).

**Pass** met, with the evidence named. **Partial** met in part. **Fail** not met. **Host** depends on how the hosting is set up and was **not verified**. **N/A** the feature does not exist here.

## 1. Summary

| Result  | Count |
| ------- | ----- |
| Pass    | 163   |
| Partial | 22    |
| Fail    | 4     |
| Host    | 10    |
| N/A     | 54    |
| Total   | 253   |

No Critical or High finding is open from this review. That statement covers this self-review only; the outside test (docs/18) is still to be done.

## 2. Open findings

Owners are proposed; the founders confirm them.

| Id  | Severity | Finding                                                                                                                                                                                                     | Plan                                                                                                                                                     | Owner                 | Due        |
| --- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ---------- |
| M-1 | Medium   | Recovery codes are 50-bit and stored as unsalted SHA-256. Someone with a database copy could search for them (they would still need the password).                                                          | Store them with a keyed or salted password hash and reissue codes.                                                                                       | Founder (engineering) | 2027-01-15 |
| M-2 | Medium   | Profile photos are not scanned for malware.                                                                                                                                                                 | Re-encode images on upload, or add a scanning service. Type, size and serving rules apply today.                                                         | Founder (engineering) | 2027-02-26 |
| M-3 | Medium   | Learners may use a password alone.                                                                                                                                                                          | Accepted for a free learning site used on shared and basic phones; second factor offered, staff required. Revisit if paid or certified content is added. | Both founders         | 2027-03-31 |
| M-4 | Medium   | Logs are not copied to a separate system, and the platform keeps them only briefly.                                                                                                                         | Choose a log store that satisfies the data-location rule (ADR-0003).                                                                                     | Founder (operations)  | 2027-01-29 |
| M-5 | Medium   | The API trusts two proxy hops. Someone who calls the Render address directly, skipping the website, can forge their address and so avoid per-address limits. Per-account lock-out and mail caps still hold. | Make the API accept only requests that came through the website (a secret header added at the edge, or one edge on a custom domain).                     | Founder (engineering) | 2027-01-15 |
| L-1 | Low      | Re-confirming identity does not issue a new session id.                                                                                                                                                     | Rotate the session there.                                                                                                                                | Founder (engineering) | 2027-03-31 |
| L-2 | Low      | Service credentials are long-lived.                                                                                                                                                                         | Rotate every six months (docs/17).                                                                                                                       | Founder (operations)  | 2027-06-30 |
| L-3 | Low      | Emailed links carry single-use tokens in the page address, so hosting access logs see them.                                                                                                                 | Consider moving the token to the URL fragment.                                                                                                           | Founder (engineering) | 2027-03-31 |
| L-4 | Low      | `minimatch` (used only by the lint tools, never shipped) has two moderate denial-of-service and escaping advisories.                                                                                        | Update when typescript-eslint and eslint accept a fixed version.                                                                                         | Founder (engineering) | 2027-03-31 |

## 3. Documented security decisions

- **Rate limits and lock-out.** Sign-in, reset and similar: `RATE_LIMIT_AUTH_PER_15MIN` per address, shared between instances. Five wrong passwords or codes lock the account with growing waits, at most 15 minutes, so a stranger cannot lock someone out for long. Account mail (verify, reset, "already registered"): three per address per hour. Forms, codes, applications, uploads and staff actions have their own limits (`app.ts`). Broad flood limits are per instance.
- **Password words refused.** See `CONTEXT_WORDS` in `backend/src/core/security/passwordPolicy.ts`: the organisation's names and initials, academy, internship, intern, student, learner, Rwanda, Kigali, password, welcome.
- **Session lifetimes.** Learners: 30 days idle, 90 days at most. This is longer than NIST SP 800-63B suggests; accepted because learners return weekly on their own phones, sensitive changes need re-authentication, and sessions can be seen and ended. Staff: 12 hours idle, 7 days, plus a second factor for the console.
- **Concurrent sessions.** Not capped. **Provider sign-in.** Our session starts at an explicit click and does not follow the provider's session.
- **Data classes.** _Restricted_: passwords, authenticator secrets, tokens, children's and guardians' data, applications, reviewer notes. Hashed or encrypted where possible, never logged, staff access by permission. _Personal_: names, contacts, progress. Access by owner and permitted staff, exportable and erasable. _Public_: courses and postings.
- **Costly operations.** Password hashing (bounded by rate limits), data export and CSV export (permission, rate limit, audit), catalogue and posting search (page size caps).

## 4. Fixing vulnerable components

| Severity | Fix or mitigate within |
| -------- | ---------------------- |
| Critical | 2 days                 |
| High     | 7 days                 |
| Medium   | 30 days                |
| Low      | 90 days                |

Security updates skip the 7-day release-age wait after a person has read the advisory. Ordinary updates are taken monthly.

## 5. Requirement by requirement

### V1 Encoding and Sanitization

| Requirement | Level | Result | Evidence or reason                                                                              |
| ----------- | ----- | ------ | ----------------------------------------------------------------------------------------------- |
| 1.1.1       | 2     | Pass   | Express decodes once, then strict Zod schemas read the result (`*.schema.ts`).                  |
| 1.1.2       | 2     | Pass   | React escapes on output; mail templates `escapeHtml`; CSV writer neutralises formulas.          |
| 1.2.1       | 1     | Pass   | React escapes on output; mail templates `escapeHtml`; CSV writer neutralises formulas.          |
| 1.2.2       | 1     | Pass   | `encodeURIComponent` for built URLs; `cleanLink` allows https only without credentials.         |
| 1.2.3       | 1     | Pass   | No hand-built script or JSON; the framework serialises page data.                               |
| 1.2.4       | 1     | Pass   | Mongoose `sanitizeFilter`, `rejectUnsafeKeys`, strict schemas, simple query parser; tests.      |
| 1.2.5       | 1     | N/A    | The API runs no shell or OS commands.                                                           |
| 1.2.6       | 2     | N/A    | No LDAP, XPath or LaTeX.                                                                        |
| 1.2.7       | 2     | N/A    | No LDAP, XPath or LaTeX.                                                                        |
| 1.2.8       | 2     | N/A    | No LDAP, XPath or LaTeX.                                                                        |
| 1.2.9       | 2     | Pass   | `escapeRegex` for every user-supplied search term.                                              |
| 1.3.1       | 1     | N/A    | No HTML or rich-text input.                                                                     |
| 1.3.2       | 1     | Pass   | No `eval`; CSP forbids it; Zod runs jitless in the browser.                                     |
| 1.3.3       | 2     | Pass   | Length limits and character rules on every field.                                               |
| 1.3.4       | 2     | Pass   | SVG uploads are refused (`sniffImage`).                                                         |
| 1.3.5       | 2     | N/A    | No user templates, Markdown or stylesheets are interpreted.                                     |
| 1.3.6       | 2     | Pass   | Outbound calls go to fixed hosts only, with redirects refused; no user-supplied URL is fetched. |
| 1.3.7       | 2     | N/A    | No user templates, Markdown or stylesheets are interpreted.                                     |
| 1.3.8       | 2     | N/A    | No JNDI, memcache or format-string APIs.                                                        |
| 1.3.9       | 2     | N/A    | No JNDI, memcache or format-string APIs.                                                        |
| 1.3.10      | 2     | N/A    | No JNDI, memcache or format-string APIs.                                                        |
| 1.3.11      | 2     | Pass   | Mail is sent through a JSON HTTP API; addresses are validated, subjects are fixed text.         |
| 1.4.1       | 2     | Pass   | Memory-safe runtime; numbers are range-checked by schemas.                                      |
| 1.4.2       | 2     | Pass   | Memory-safe runtime; numbers are range-checked by schemas.                                      |
| 1.4.3       | 2     | Pass   | Memory-safe runtime; numbers are range-checked by schemas.                                      |
| 1.5.1       | 1     | N/A    | No XML is parsed.                                                                               |
| 1.5.2       | 2     | Pass   | Only JSON is parsed, into strict schemas; forbidden keys rejected.                              |

### V2 Validation and Business Logic

| Requirement | Level | Result  | Evidence or reason                                                                                |
| ----------- | ----- | ------- | ------------------------------------------------------------------------------------------------- |
| 2.1.1       | 1     | Partial | The rules are the Zod schemas in code; there is no separate written catalogue.                    |
| 2.1.2       | 2     | Partial | The rules are the Zod schemas in code; there is no separate written catalogue.                    |
| 2.1.3       | 2     | Pass    | Limits documented in docs/03, docs/07 and docs/15 section 3.                                      |
| 2.2.1       | 1     | Pass    | Strict Zod schemas on the server for every body and query.                                        |
| 2.2.2       | 1     | Pass    | Strict Zod schemas on the server for every body and query.                                        |
| 2.2.3       | 2     | Pass    | Strict Zod schemas on the server for every body and query.                                        |
| 2.3.1       | 1     | Pass    | Application and access state machines, checked on the server; tests.                              |
| 2.3.2       | 2     | Pass    | Open-application cap, supervisor capacity, referral thresholds; tests.                            |
| 2.3.3       | 2     | Partial | No multi-document transactions; compare-and-set, unique indexes and claim-then-create instead.    |
| 2.3.4       | 2     | Pass    | Unique indexes and compare-and-set for slots, codes and redemptions; integration tests.           |
| 2.4.1       | 2     | Pass    | Per-IP limits (shared across instances for sensitive routes), per-account lock-out and mail caps. |

### V3 Web Frontend Security

| Requirement | Level | Result  | Evidence or reason                                                                                         |
| ----------- | ----- | ------- | ---------------------------------------------------------------------------------------------------------- |
| 3.2.1       | 1     | Pass    | API: `default-src 'none'` and nosniff; photos served with their real type and nosniff.                     |
| 3.2.2       | 1     | Pass    | React text rendering; no `dangerouslySetInnerHTML` on user content.                                        |
| 3.3.1       | 1     | Pass    | `__Host-` session cookie and `__Secure-` sign-in cookies in production, Secure, HttpOnly, SameSite=Lax.    |
| 3.3.2       | 2     | Pass    | `__Host-` session cookie and `__Secure-` sign-in cookies in production, Secure, HttpOnly, SameSite=Lax.    |
| 3.3.3       | 2     | Partial | Session cookie is `__Host-`; the short-lived sign-in cookies are `__Secure-` because they are path-scoped. |
| 3.3.4       | 2     | Pass    | `__Host-` session cookie and `__Secure-` sign-in cookies in production, Secure, HttpOnly, SameSite=Lax.    |
| 3.4.1       | 1     | Pass    | One year with includeSubDomains, on the API (helmet) and the website.                                      |
| 3.4.2       | 1     | Pass    | Exact-origin CORS allow-list.                                                                              |
| 3.4.3       | 2     | Pass    | Website: enforced CSP with nonce, `object-src 'none'`, `base-uri 'none'`; browser test.                    |
| 3.4.4       | 2     | Pass    | Set on API and website.                                                                                    |
| 3.4.5       | 2     | Pass    | Set on API and website.                                                                                    |
| 3.4.6       | 2     | Pass    | Set on API and website.                                                                                    |
| 3.5.1       | 1     | Pass    | Origin allow-list, JSON content type and a custom header; tests.                                           |
| 3.5.2       | 1     | Pass    | Origin allow-list, JSON content type and a custom header; tests.                                           |
| 3.5.3       | 1     | Partial | Changes use POST/PUT/PATCH/DELETE. The OAuth start and callback are GETs, protected by sealed state.       |
| 3.5.4       | 2     | Pass    | One application; the API is reached through the website's own `/api` path or its own host.                 |
| 3.5.5       | 2     | N/A     | No postMessage listeners.                                                                                  |
| 3.7.1       | 2     | Pass    | Standard web platform only.                                                                                |
| 3.7.2       | 2     | Pass    | Server redirects go only to configured providers and the site itself.                                      |

### V4 API and Web Service

| Requirement | Level | Result  | Evidence or reason                                                                                |
| ----------- | ----- | ------- | ------------------------------------------------------------------------------------------------- |
| 4.1.1       | 1     | Pass    | Express and the storage routes set the type; text types carry utf-8.                              |
| 4.1.2       | 2     | Host    | HTTPS redirection is done by Vercel and Render.                                                   |
| 4.1.3       | 2     | Partial | `TRUST_PROXY` fixes the hop count, but a direct call to the API host skips one hop (finding M-5). |
| 4.2.1       | 2     | Host    | Request framing is handled by the platform proxies and Node's parser.                             |
| 4.3.1       | 2     | N/A     | No GraphQL.                                                                                       |
| 4.3.2       | 2     | N/A     | No GraphQL.                                                                                       |
| 4.4.1       | 1     | N/A     | No WebSockets.                                                                                    |
| 4.4.2       | 2     | N/A     | No WebSockets.                                                                                    |
| 4.4.3       | 2     | N/A     | No WebSockets.                                                                                    |
| 4.4.4       | 2     | N/A     | No WebSockets.                                                                                    |

### V5 File Handling

| Requirement | Level | Result | Evidence or reason                                            |
| ----------- | ----- | ------ | ------------------------------------------------------------- |
| 5.1.1       | 2     | Pass   | docs/13: one upload (profile photo), PNG/JPEG/WebP, 256 KB.   |
| 5.2.1       | 1     | Pass   | 256 KB cap and per-route rate limit.                          |
| 5.2.2       | 1     | Pass   | Magic bytes must match the declared type.                     |
| 5.2.3       | 2     | N/A    | No archives are accepted.                                     |
| 5.3.1       | 1     | Pass   | Files are stored in MongoDB or private R2 and never executed. |
| 5.3.2       | 1     | Pass   | Storage keys are generated by the server.                     |
| 5.4.1       | 2     | Pass   | Storage keys are generated by the server.                     |
| 5.4.2       | 2     | Pass   | Storage keys are generated by the server.                     |
| 5.4.3       | 2     | Fail   | No antivirus scan of photos (see finding M-2).                |

### V6 Authentication

| Requirement | Level | Result  | Evidence or reason                                                                                  |
| ----------- | ----- | ------- | --------------------------------------------------------------------------------------------------- |
| 6.1.1       | 1     | Pass    | docs/15 section 3: limits and lock-out; lock-out is temporary (max 15 min).                         |
| 6.1.2       | 2     | Pass    | `CONTEXT_WORDS` in `passwordPolicy.ts`, listed in section 3.                                        |
| 6.1.3       | 2     | Pass    | docs/13: password, provider sign-in, second factor.                                                 |
| 6.2.1       | 1     | Pass    | Minimum 10, maximum 128.                                                                            |
| 6.2.2       | 1     | Pass    | Account security page; current password required.                                                   |
| 6.2.3       | 1     | Pass    | Account security page; current password required.                                                   |
| 6.2.4       | 1     | Partial | Short built-in list plus the HIBP breached-password check, which is skipped if HIBP is unreachable. |
| 6.2.5       | 1     | Pass    | No composition rules.                                                                               |
| 6.2.6       | 1     | Pass    | Password inputs, paste and password managers allowed.                                               |
| 6.2.7       | 1     | Pass    | Password inputs, paste and password managers allowed.                                               |
| 6.2.8       | 1     | Pass    | Hashed exactly as received (argon2id).                                                              |
| 6.2.9       | 2     | Pass    | Minimum 10, maximum 128.                                                                            |
| 6.2.10      | 2     | Pass    | No forced rotation.                                                                                 |
| 6.2.11      | 2     | Pass    | `CONTEXT_WORDS` in `passwordPolicy.ts`, listed in section 3.                                        |
| 6.2.12      | 2     | Partial | Short built-in list plus the HIBP breached-password check, which is skipped if HIBP is unreachable. |
| 6.3.1       | 1     | Pass    | Lock-out, shared rate limits, mail caps; tests including two instances.                             |
| 6.3.2       | 1     | Pass    | No default accounts; staff roles are granted by script.                                             |
| 6.3.3       | 2     | Fail    | Second factor is required for staff and optional for learners (finding M-3).                        |
| 6.3.4       | 2     | Pass    | All paths documented in docs/13 and share one session opener.                                       |
| 6.4.1       | 1     | Pass    | Random 256-bit link tokens, single use, with expiry.                                                |
| 6.4.2       | 1     | Pass    | No hints or secret questions.                                                                       |
| 6.4.3       | 2     | Pass    | Reset does not sign in or remove the second factor.                                                 |
| 6.4.4       | 2     | Pass    | Recovery codes; otherwise the identity check in docs/17 before an admin reset.                      |
| 6.5.1       | 2     | Pass    | TOTP step and recovery codes are consumed atomically; tokens single use.                            |
| 6.5.2       | 2     | Fail    | Recovery codes have 50 bits and are stored as unsalted SHA-256 (finding M-1).                       |
| 6.5.3       | 2     | Pass    | Node `crypto` random generator.                                                                     |
| 6.5.4       | 2     | Pass    | Node `crypto` random generator.                                                                     |
| 6.5.5       | 2     | Partial | Sign-up mail code lives 10 minutes; TOTP accepts one 30-second step either side for clock drift.    |
| 6.6.1       | 2     | N/A     | No SMS or phone codes.                                                                              |
| 6.6.2       | 2     | Pass    | The mail code is sealed to one sign-up and mailbox.                                                 |
| 6.6.3       | 2     | Pass    | Rate limited; 8 digits; 10-minute life.                                                             |
| 6.8.1       | 2     | Pass    | Identity is (provider, subject).                                                                    |
| 6.8.2       | 2     | Pass    | id_token signature, issuer, audience, expiry and nonce checked with `jose`; tests.                  |
| 6.8.3       | 2     | N/A     | No SAML.                                                                                            |
| 6.8.4       | 2     | N/A     | No function depends on the provider's authentication strength; staff still use our TOTP.            |

### V7 Session Management

| Requirement | Level | Result  | Evidence or reason                                                                                 |
| ----------- | ----- | ------- | -------------------------------------------------------------------------------------------------- |
| 7.1.1       | 2     | Pass    | Section 3 states the lifetimes and why they are longer than NIST for learners.                     |
| 7.1.2       | 2     | Pass    | Section 3: no cap; people can see and end their sessions.                                          |
| 7.1.3       | 2     | Pass    | Section 3: our session is independent of the provider's.                                           |
| 7.2.1       | 1     | Pass    | Server-side reference sessions with 256-bit random ids, stored hashed.                             |
| 7.2.2       | 1     | Pass    | Server-side reference sessions with 256-bit random ids, stored hashed.                             |
| 7.2.3       | 1     | Pass    | Server-side reference sessions with 256-bit random ids, stored hashed.                             |
| 7.2.4       | 1     | Partial | New session on sign-in and rotation every 24 h; 'confirm it is you' does not rotate (finding L-1). |
| 7.3.1       | 2     | Pass    | Learners 30 days idle / 90 days; staff 12 hours / 7 days.                                          |
| 7.3.2       | 2     | Pass    | Learners 30 days idle / 90 days; staff 12 hours / 7 days.                                          |
| 7.4.1       | 1     | Pass    | Server-side revocation on sign-out, expiry, pause, suspend and delete.                             |
| 7.4.2       | 1     | Pass    | Server-side revocation on sign-out, expiry, pause, suspend and delete.                             |
| 7.4.3       | 2     | Pass    | Password change and reset revoke; 'sign out my other devices' after factor changes.                |
| 7.4.4       | 2     | Pass    | Header menu on every signed-in page.                                                               |
| 7.4.5       | 2     | Partial | Staff can end one person's sessions; ending everyone's is a database step in docs/17.              |
| 7.5.1       | 2     | Pass    | Recent re-authentication required.                                                                 |
| 7.5.2       | 2     | Pass    | Account security page lists and ends sessions.                                                     |
| 7.6.1       | 2     | Pass    | Section 3.                                                                                         |
| 7.6.2       | 2     | Pass    | Sign-in starts only from a button press.                                                           |

### V8 Authorization

| Requirement | Level | Result | Evidence or reason                                                       |
| ----------- | ----- | ------ | ------------------------------------------------------------------------ |
| 8.1.1       | 1     | Pass   | `permissions.ts`, `policy.ts`, docs/03 and docs/07 section on audiences. |
| 8.1.2       | 2     | Pass   | `permissions.ts`, `policy.ts`, docs/03 and docs/07 section on audiences. |
| 8.2.1       | 1     | Pass   | Deny-by-default permissions and ownership filters; cross-user tests.     |
| 8.2.2       | 1     | Pass   | Deny-by-default permissions and ownership filters; cross-user tests.     |
| 8.2.3       | 2     | Pass   | Allow-list DTOs per audience and strict input schemas.                   |
| 8.3.1       | 1     | Pass   | Deny-by-default permissions and ownership filters; cross-user tests.     |
| 8.4.1       | 2     | N/A    | Single tenant.                                                           |

### V9 Self-contained Tokens

| Requirement | Level | Result | Evidence or reason                                                                            |
| ----------- | ----- | ------ | --------------------------------------------------------------------------------------------- |
| 9.1.1       | 1     | Pass   | Sealed values are authenticated; id_tokens verified with a fixed algorithm and provider keys. |
| 9.1.2       | 1     | Pass   | Sealed values are authenticated; id_tokens verified with a fixed algorithm and provider keys. |
| 9.1.3       | 1     | Pass   | Sealed values are authenticated; id_tokens verified with a fixed algorithm and provider keys. |
| 9.2.1       | 1     | Pass   | Sealed values are authenticated; id_tokens verified with a fixed algorithm and provider keys. |
| 9.2.2       | 2     | Pass   | Sealed values are authenticated; id_tokens verified with a fixed algorithm and provider keys. |
| 9.2.3       | 2     | Pass   | Sealed values are authenticated; id_tokens verified with a fixed algorithm and provider keys. |
| 9.2.4       | 2     | N/A    | We issue no tokens to other services.                                                         |

### V10 OAuth and OIDC

| Requirement | Level | Result | Evidence or reason                                                           |
| ----------- | ----- | ------ | ---------------------------------------------------------------------------- |
| 10.1.1      | 2     | Pass   | Provider tokens stay on the server and are not stored in the browser.        |
| 10.1.2      | 2     | Pass   | State, nonce and PKCE sealed to a browser cookie; compared in constant time. |
| 10.2.1      | 2     | Pass   | State, nonce and PKCE sealed to a browser cookie; compared in constant time. |
| 10.2.2      | 2     | Pass   | A separate callback per provider, and the sealed state names the provider.   |
| 10.3.1      | 2     | N/A    | Not an OAuth resource server.                                                |
| 10.3.2      | 2     | N/A    | Not an OAuth resource server.                                                |
| 10.3.3      | 2     | N/A    | Not an OAuth resource server.                                                |
| 10.3.4      | 2     | N/A    | Not an OAuth resource server.                                                |
| 10.4.1      | 1     | N/A    | Not an authorization server.                                                 |
| 10.4.2      | 1     | N/A    | Not an authorization server.                                                 |
| 10.4.3      | 1     | N/A    | Not an authorization server.                                                 |
| 10.4.4      | 1     | N/A    | Not an authorization server.                                                 |
| 10.4.5      | 1     | N/A    | Not an authorization server.                                                 |
| 10.4.6      | 2     | N/A    | Not an authorization server.                                                 |
| 10.4.7      | 2     | N/A    | Not an authorization server.                                                 |
| 10.4.8      | 2     | N/A    | Not an authorization server.                                                 |
| 10.4.9      | 2     | N/A    | Not an authorization server.                                                 |
| 10.4.10     | 2     | N/A    | Not an authorization server.                                                 |
| 10.4.11     | 2     | N/A    | Not an authorization server.                                                 |
| 10.5.1      | 2     | Pass   | Nonce, subject, fixed issuer configuration and audience are checked; tests.  |
| 10.5.2      | 2     | Pass   | Nonce, subject, fixed issuer configuration and audience are checked; tests.  |
| 10.5.3      | 2     | Pass   | Nonce, subject, fixed issuer configuration and audience are checked; tests.  |
| 10.5.4      | 2     | Pass   | Nonce, subject, fixed issuer configuration and audience are checked; tests.  |
| 10.5.5      | 2     | N/A    | No back-channel logout.                                                      |
| 10.6.1      | 2     | N/A    | Not an OpenID provider.                                                      |
| 10.6.2      | 2     | N/A    | Not an OpenID provider.                                                      |
| 10.7.1      | 2     | N/A    | Not an OpenID provider.                                                      |
| 10.7.2      | 2     | N/A    | Not an OpenID provider.                                                      |
| 10.7.3      | 2     | N/A    | Not an OpenID provider.                                                      |

### V11 Cryptography

| Requirement | Level | Result  | Evidence or reason                                                                 |
| ----------- | ----- | ------- | ---------------------------------------------------------------------------------- |
| 11.1.1      | 2     | Pass    | Key inventory and lifecycle in docs/17 section 4.                                  |
| 11.1.2      | 2     | Pass    | Key inventory and lifecycle in docs/17 section 4.                                  |
| 11.2.1      | 2     | Pass    | Node `crypto` and `jose`.                                                          |
| 11.2.2      | 2     | Pass    | Versioned password hash and sealed-value formats; key rotation tool.               |
| 11.2.3      | 2     | Partial | AES-256, SHA-256, argon2id; TOTP uses HMAC-SHA-1 as authenticator apps require.    |
| 11.3.1      | 1     | Pass    | AES-256-GCM only.                                                                  |
| 11.3.2      | 1     | Pass    | AES-256-GCM only.                                                                  |
| 11.3.3      | 2     | Pass    | AES-256-GCM only.                                                                  |
| 11.4.1      | 1     | Partial | SHA-256 elsewhere; SHA-1 only for TOTP and the HIBP range lookup.                  |
| 11.4.2      | 2     | Pass    | argon2id, 19 MiB, 2 passes.                                                        |
| 11.4.3      | 2     | Pass    | SHA-256 for integrity.                                                             |
| 11.4.4      | 2     | N/A     | No keys are derived from passwords; server keys are high-entropy random values.    |
| 11.5.1      | 2     | Partial | Sessions and tokens are 256-bit CSPRNG; request ids are UUIDs but are not secrets. |
| 11.6.1      | 2     | Pass    | Library and Node defaults.                                                         |

### V12 Secure Communication

| Requirement | Level | Result  | Evidence or reason                                                                                     |
| ----------- | ----- | ------- | ------------------------------------------------------------------------------------------------------ |
| 12.1.1      | 1     | Host    | TLS versions, ciphers and certificates are set by Vercel and Render; verify with an external TLS test. |
| 12.1.2      | 2     | Host    | TLS versions, ciphers and certificates are set by Vercel and Render; verify with an external TLS test. |
| 12.1.3      | 2     | N/A     | No mutual TLS.                                                                                         |
| 12.2.1      | 1     | Host    | TLS versions, ciphers and certificates are set by Vercel and Render; verify with an external TLS test. |
| 12.2.2      | 1     | Host    | TLS versions, ciphers and certificates are set by Vercel and Render; verify with an external TLS test. |
| 12.3.1      | 2     | Partial | Outbound HTTPS only. The database URI must use TLS; the code does not enforce it.                      |
| 12.3.2      | 2     | Pass    | Certificate checking is never disabled.                                                                |
| 12.3.3      | 2     | Host    | Website to API runs over HTTPS between Vercel and Render.                                              |
| 12.3.4      | 2     | Host    | Website to API runs over HTTPS between Vercel and Render.                                              |

### V13 Configuration

| Requirement | Level | Result  | Evidence or reason                                                                         |
| ----------- | ----- | ------- | ------------------------------------------------------------------------------------------ |
| 13.1.1      | 2     | Pass    | docs/06 and docs/12 list external services.                                                |
| 13.2.1      | 2     | Partial | Services use long-lived connection strings and API keys; rotate per docs/17 (finding L-2). |
| 13.2.2      | 2     | Host    | Use a database user limited to this database and an R2 token limited to one bucket.        |
| 13.2.3      | 2     | Pass    | Production requires configured secrets; compose binds locally.                             |
| 13.2.4      | 2     | Pass    | The code contacts a fixed set of hosts.                                                    |
| 13.2.5      | 2     | Partial | Application-level only; no network egress rules on the hosting plan.                       |
| 13.3.1      | 2     | Pass    | Platform secret stores; gitleaks in CI; nothing secret in the repository or image.         |
| 13.3.2      | 2     | Host    | Limit who can open the Render, Vercel and GitHub settings.                                 |
| 13.4.1      | 1     | Pass    | Image is built from `dist` and production packages only.                                   |
| 13.4.2      | 2     | Pass    | `NODE_ENV=production`; the dev server refuses to run there.                                |
| 13.4.3      | 2     | Pass    | No directory listing.                                                                      |
| 13.4.4      | 2     | Pass    | No route answers TRACE.                                                                    |
| 13.4.5      | 2     | Pass    | Only health and readiness are public.                                                      |

### V14 Data Protection

| Requirement | Level | Result  | Evidence or reason                                                                                     |
| ----------- | ----- | ------- | ------------------------------------------------------------------------------------------------------ |
| 14.1.1      | 2     | Pass    | docs/02 and section 3 classify the data.                                                               |
| 14.1.2      | 2     | Pass    | docs/02 and section 3 classify the data.                                                               |
| 14.2.1      | 1     | Partial | API calls keep secrets in bodies; emailed links carry single-use tokens in the page URL (finding L-3). |
| 14.2.2      | 2     | Pass    | `Cache-Control: no-store` on the API.                                                                  |
| 14.2.3      | 2     | Pass    | No analytics or trackers. Google Fonts sees the visitor's address only.                                |
| 14.2.4      | 2     | Partial | Retention and redaction built; encryption at rest depends on the database host.                        |
| 14.3.1      | 1     | Pass    | Cached personal data is removed on sign-out.                                                           |
| 14.3.2      | 2     | Pass    | `Cache-Control: no-store` on the API.                                                                  |
| 14.3.3      | 2     | Pass    | Browser storage holds only the cookie choice and a referral code.                                      |

### V15 Secure Coding and Architecture

| Requirement | Level | Result  | Evidence or reason                                               |
| ----------- | ----- | ------- | ---------------------------------------------------------------- |
| 15.1.1      | 1     | Pass    | Section 4 sets the time frames.                                  |
| 15.1.2      | 2     | Pass    | CycloneDX SBOM per release; lockfiles.                           |
| 15.1.3      | 2     | Pass    | Section 3 lists the costly operations and their limits.          |
| 15.2.1      | 1     | Pass    | `npm audit` and `bun audit` gates, image scan, Dependabot.       |
| 15.2.2      | 2     | Pass    | Section 3 lists the costly operations and their limits.          |
| 15.2.3      | 2     | Pass    | Test and development code is excluded from the production build. |
| 15.3.1      | 1     | Pass    | Allow-list DTOs.                                                 |
| 15.3.2      | 2     | Pass    | Outbound requests refuse redirects.                              |
| 15.3.3      | 2     | Pass    | Strict schemas reject unknown fields.                            |
| 15.3.4      | 2     | Partial | `TRUST_PROXY` hop count; see finding M-5.                        |
| 15.3.5      | 2     | Pass    | TypeScript strict mode, strict equality lint, schemas.           |
| 15.3.6      | 2     | Pass    | TypeScript strict mode, strict equality lint, schemas.           |
| 15.3.7      | 2     | Pass    | TypeScript strict mode, strict equality lint, schemas.           |

### V16 Security Logging and Error Handling

| Requirement | Level | Result  | Evidence or reason                                                                      |
| ----------- | ----- | ------- | --------------------------------------------------------------------------------------- |
| 16.1.1      | 2     | Pass    | docs/17 section 1.                                                                      |
| 16.2.1      | 2     | Pass    | Time, request id, actor, action, outcome and address prefix; UTC.                       |
| 16.2.2      | 2     | Pass    | Time, request id, actor, action, outcome and address prefix; UTC.                       |
| 16.2.3      | 2     | Pass    | stdout and the audit collection only.                                                   |
| 16.2.4      | 2     | Pass    | JSON lines.                                                                             |
| 16.2.5      | 2     | Pass    | Headers, bodies and queries not logged; errors scrubbed; tests.                         |
| 16.3.1      | 2     | Pass    | Audit events for every authentication step.                                             |
| 16.3.2      | 2     | Pass    | 403s are logged with the person and route; 401 and 404 appear in request logs.          |
| 16.3.3      | 2     | Pass    | Audit events, rate-limit warnings and alerts.                                           |
| 16.3.4      | 2     | Pass    | Unhandled errors, failed mail and failed storage are logged.                            |
| 16.4.1      | 2     | Pass    | JSON encoding by pino; inbound request ids are format-checked.                          |
| 16.4.2      | 2     | Partial | Audit log has no update or delete in the code; database administrators could change it. |
| 16.4.3      | 2     | Fail    | Logs stay on the hosting platform; no separate log system (finding M-4).                |
| 16.5.1      | 2     | Pass    | Generic errors; tests.                                                                  |
| 16.5.2      | 2     | Pass    | Mail, breach check and storage failures are handled with time limits.                   |
| 16.5.3      | 2     | Partial | Fails closed, except the breached-password check which fails open by design.            |

### V17 WebRTC

| Requirement | Level | Result | Evidence or reason |
| ----------- | ----- | ------ | ------------------ |
| 17.1.1      | 2     | N/A    | No WebRTC.         |
| 17.2.1      | 2     | N/A    | No WebRTC.         |
| 17.2.2      | 2     | N/A    | No WebRTC.         |
| 17.2.3      | 2     | N/A    | No WebRTC.         |
| 17.2.4      | 2     | N/A    | No WebRTC.         |
| 17.3.1      | 2     | N/A    | No WebRTC.         |
| 17.3.2      | 2     | N/A    | No WebRTC.         |
