# ADR 0011: Resilient YouTube resolution and mixed bulk import

Status: accepted (December 2026). Extends [ADR 0010](0010-video-courses-youtube-and-direct-upload.md).

## Context

Pasting a playlist in "Course from YouTube" failed with "Something went wrong on our side". The API log showed
`POST /admin/youtube/resolve` answering 502 within about a second, and the "server errors" alert fired.

- With no `YOUTUBE_API_KEY`, a playlist that cannot be read answers 404, never 502. A 502 therefore means a key was
  set and Google refused it (a key restricted to websites sends no referrer from a server; the Data API not enabled
  for the key's project; quota used up).
- The resolver treated that refusal as "YouTube is down" and gave up, instead of using the public pages it already
  knew how to read.
- The console replaced the API's message with a generic one, so nobody could tell what to fix.
- Uploading a video file existed, but only inside a single lesson, and only when R2 was configured. The bulk
  dialogs had no upload, and a disabled upload tab said little.

## Decision

1. **A refused key is not a failed lookup.** On a refusal that is about the key (not the link), the resolver reads
   the public pages instead, remembers the reason in plain words (`health()`), logs one warning, and leaves the key
   alone for five minutes. A playlist link is not blamed on the key when YouTube says it is private or missing.
2. **Public pages go further.** Playlists are read from the playlist page (up to 100 videos, titles and lengths),
   with the public feed (first 15) as the next fallback. A busy YouTube (429, 5xx) or a blocked server address says
   nothing about the video, so it is returned as "unverified" and the person types the title and length.
3. **Failures that are not our fault are not 5xx.** Lookup failures answer 422, 404 or 424 with specific codes
   (`NOT_YOUTUBE`, `YOUTUBE_NOT_FOUND`, `YOUTUBE_UNAVAILABLE`), so the server-errors alert stays meaningful.
4. **The console says what the API says** for video-link and upload problems (an allow-list of codes whose messages
   are written to be shown). Other errors keep the console's own wording.
5. **One importer for both sources.** "Course from videos" and "Add videos" accept YouTube links and dropped files in
   one list, so a course can mix them. Files are sent straight to storage two at a time with progress, retry and
   cancel; the length and a poster frame are read in the browser.
6. **The setup is visible.** `GET /admin/media/status` reports whether the key works and which R2 settings are
   missing. `POST /admin/media/check` writes, reads and deletes a test object. The Courses page shows both.

## Consequences

- Pasting a link keeps working while the technical owner fixes the key; the console says the key needs attention.
- The public-page reader depends on YouTube's page layout. It is best effort; the Data API remains the exact path,
  and every field it cannot read falls back to typing it by hand.
- A file whose upload was cancelled or abandoned may leave an orphan object in the bucket. `npm run media:migrate`
  tooling does not clean these up; a lifecycle rule on `lesson-videos/` for unreferenced objects is a follow-up.
