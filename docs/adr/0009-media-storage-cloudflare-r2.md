# ADR-0009: Media files in a private Cloudflare R2 bucket, served through the API

- Status: Accepted by the product owner. **Legal confirmation needed before real learner data (see below).**
- Date: 2026-12-04

## Context

Profile photos were stored in MongoDB (doc 13, known limit 5). The product owner asked for media storage in
Cloudflare R2 and created the bucket `mdl-media`. Doc 06 already recommends R2.

## Decision

- Photo bytes go to R2 through its S3-compatible API. MongoDB keeps only the record and the object key.
- The bucket stays **private**: no public bucket address, no custom domain, no links given to browsers. The API
  reads the object and applies the profile visibility rules, as before.
- Signing uses `aws4fetch` (MIT, no dependencies, pinned) instead of the much larger AWS SDK.
- All four `R2_*` settings or none. Without them photos stay in MongoDB, so local work needs no account.
- A new key per upload; the old object is deleted after the record switches. Account purge deletes the object
  before the record, so a storage outage delays a purge and never strands a photo silently.

## Open issue: data location

Photos are personal data. ADR-0003 says personal data is stored in Rwanda unless the NCSA registration
certificate authorises storage abroad, and R2 has no Rwanda location. **Use synthetic data only until counsel
confirms the authorisation covers R2**, or remove the `R2_*` settings. Add Cloudflare to the privacy notice as a
processor.

## Consequences

- Each photo view is one read from R2 through the API (browsers cache it privately for an hour).
- A replaced photo whose old object cannot be deleted is logged (`old photo was not deleted`) for manual removal.
