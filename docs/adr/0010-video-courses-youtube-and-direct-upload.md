# ADR-0010: Video courses: paste a YouTube link, or upload straight to R2

- Status: Accepted by the product owner.
- Date: 2026-12-05

## Context

Lessons could only point at a YouTube video, and the admin typed the id, title and length by hand. The product owner
wants YouTube to stay the main method, with a way to just paste a link, plus an upload option.

## Decision

- A lesson video is either `youtube` (id, duration) or `upload` (R2 object key, content type, size, duration).
- **Paste and go.** `POST /admin/media/youtube/resolve` accepts any YouTube address (watch, short, embed, live,
  playlist). It uses the Data API when `YOUTUBE_API_KEY` is set, otherwise oEmbed, the watch page and the public
  playlist feed (first 15 videos). Requests are SSRF-safe: only YouTube hosts, no redirects off them.
- **Quick course.** `/courses/quick` builds a draft course from a link or playlist; the admin can also bulk-add
  lessons to an existing course and publish all at once.
- **Upload.** The API signs a short PUT link with the content type fixed; the browser sends the file to R2; saving
  the lesson checks the object by HEAD (type, size, key pattern). A replaced or deleted lesson video is removed.
- **Playback.** Learners with access receive a 4-hour signed GET link. The bucket stays private and the object key
  is never exposed.
- Direct browser-to-R2 transfer (not through the API) avoids API bandwidth cost and cookie/SameSite problems.
  It needs an R2 CORS rule and `VITE_MEDIA_ORIGIN` (docs/14-media-storage.md).

## Consequences

- Uploads are available only when R2 is configured; otherwise the Upload tab explains why and YouTube still works.
- Signed links can be shared for up to 4 hours; use YouTube unlisted/private settings for stricter needs.
- Large videos are not transcoded; admins should upload web-friendly MP4/WebM.
