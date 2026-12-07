# 14 — Media storage (Cloudflare R2)

Why and limits: [ADR-0009](adr/0009-media-storage-cloudflare-r2.md).

## What is stored there

- Profile photos (`avatars/<user id>/<random>.<ext>`), read through the API.
- Uploaded lesson videos (`lesson-videos/<32 hex>.mp4|webm|mov`), sent from the browser straight to R2 and played
  back through short-lived links ([ADR-0010](adr/0010-video-courses-youtube-and-direct-upload.md)).

YouTube stays the main way to add a lesson video (ADR-0005): the admin pastes a link and the platform fills in the
title, length and picture. Upload is the second choice and needs the settings below.

## Switch it on

1. **Cloudflare > R2 > Manage API tokens**: create a token with **Object Read & Write**, limited to the one
   bucket. Keep the Access Key ID and Secret Access Key. (The "token value" shown with them is for Cloudflare's
   own API and is not used here.)
2. Keep the bucket private: leave public access and custom domains off.
   Photos need no CORS rule. **Lesson-video upload does**, because the browser sends the file to the bucket with a
   signed link. R2 > bucket > Settings > CORS policy:

```json
[
  {
    "AllowedOrigins": ["https://<your website>"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```

3. Set on the API (Render > Environment), never in git or the website:

| Setting                | Value                                                                               |
| ---------------------- | ----------------------------------------------------------------------------------- |
| `R2_ENDPOINT`          | `https://<account id>.r2.cloudflarestorage.com` (no bucket name, no trailing slash) |
| `R2_BUCKET`            | `mdl-media`                                                                         |
| `R2_ACCESS_KEY_ID`     | secret                                                                              |
| `R2_SECRET_ACCESS_KEY` | secret                                                                              |

4. For video playback and upload, set on the **website build** `VITE_MEDIA_ORIGIN=https://<account id>.r2.cloudflarestorage.com`
   (it adds that origin to `media-src` and `connect-src` in the Content-Security-Policy). Optional on the API:
   `VIDEO_UPLOAD_MAX_MB` (largest accepted video in MB, default 500) and `YOUTUBE_API_KEY` (YouTube Data API
   key: exact lengths and playlists of up to 100 videos; without it the platform reads public pages and the
   playlist feed, which gives the first 15 videos).
5. Redeploy. The log shows `"media":"r2"`.
6. In the Render shell: `npm run media:check` (writes, reads and deletes a test object).
7. Move photos uploaded earlier: `npm run media:migrate -- --dry`, then `npm run media:migrate`.

## Checking it from the console

Open **Admin → Courses**. Two cards show where videos can come from:

- **YouTube links**: whether the Data API key works. If Google refuses it, the card says why (for example "the key
  is restricted to websites"). Links keep working from public pages meanwhile.
- **Upload video files**: ready or not. When ready, **Test storage** writes, reads and removes a small test object and
  reports each step. It cannot see the bucket's CORS rule: if the test passes but a real upload fails in the
  browser, fix the CORS rule (the allowed origin must be the website's address).

Uploads are in **Course from videos** (Upload files tab, many files at once) and in each lesson (Video → Upload a
file).

## YouTube API key checklist

In Google Cloud: enable _YouTube Data API v3_ on the key's project; under the key's restrictions set
_Application restrictions_ to **None** (or to the server's IP, not websites) and _API restrictions_ to YouTube Data
API v3. From the Render shell, `npm run youtube:check` (optionally with your own links) shows what works and why not.

## Going back

Removing the settings stops new uploads going to R2, but photos already there cannot be served or purged without
them. Keep the settings until those photos are removed or copied back.

## Testing

`media.integration.test.ts` runs against any S3-compatible server (for example MinIO) when `MONGODB_TEST_URI` and
the `R2_TEST_*` variables are set.
