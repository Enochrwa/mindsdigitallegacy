# 14 — Media storage (Cloudflare R2)

Why and limits: [ADR-0009](adr/0009-media-storage-cloudflare-r2.md).

## What is stored there

Profile photos (`avatars/<user id>/<random>.<ext>`). Course videos stay on YouTube (ADR-0005). There is no other
upload feature today.

## Switch it on

1. **Cloudflare > R2 > Manage API tokens**: create a token with **Object Read & Write**, limited to the one
   bucket. Keep the Access Key ID and Secret Access Key. (The "token value" shown with them is for Cloudflare's
   own API and is not used here.)
2. Keep the bucket private: leave public access and custom domains off. No CORS rule is needed, because browsers
   never talk to the bucket.
3. Set on the API (Render > Environment), never in git or the website:

| Setting | Value |
| --- | --- |
| `R2_ENDPOINT` | `https://<account id>.r2.cloudflarestorage.com` (no bucket name, no trailing slash) |
| `R2_BUCKET` | `mdl-media` |
| `R2_ACCESS_KEY_ID` | secret |
| `R2_SECRET_ACCESS_KEY` | secret |

4. Redeploy. The log shows `"media":"r2"`.
5. In the Render shell: `npm run media:check` (writes, reads and deletes a test object).
6. Move photos uploaded earlier: `npm run media:migrate -- --dry`, then `npm run media:migrate`.

## Going back

Removing the settings stops new uploads going to R2, but photos already there cannot be served or purged without
them. Keep the settings until those photos are removed or copied back.

## Testing

`media.integration.test.ts` runs against any S3-compatible server (for example MinIO) when `MONGODB_TEST_URI` and
the `R2_TEST_*` variables are set.
