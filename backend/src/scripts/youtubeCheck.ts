/**
 * "Why does pasting a YouTube link fail?" Run it where the API runs (Render shell), with the same settings:
 *
 *   npm run youtube:check                      # tests a public video and a public playlist
 *   npm run youtube:check -- <link> [<link>]   # tests your own links
 *
 * It shows whether the YouTube Data API key works (and if not, exactly why) and what the public pages give.
 */
/* eslint-disable no-console */
import { loadEnv } from "../config/env.js";
import { createYoutubeResolver, YoutubeResolveError } from "../modules/media/youtube.resolve.js";

const SAMPLES = [
  "https://www.youtube.com/watch?v=jNQXAC9IVRw",
  "https://www.youtube.com/playlist?list=PLBlnK6fEyqRgLLlzdgiTUKULKJPYc0A4q",
];

const env = loadEnv();
const links = process.argv.slice(2).length > 0 ? process.argv.slice(2) : SAMPLES;
console.log(
  env.YOUTUBE_API_KEY === undefined
    ? "YOUTUBE_API_KEY is not set: only the public pages are used (playlists: up to 100 videos, lengths best effort)."
    : "YOUTUBE_API_KEY is set: trying the Data API first.",
);

const resolver = createYoutubeResolver({
  apiKey: env.YOUTUBE_API_KEY,
  onApiProblem: (problem) => console.log(`  ! The API key is refused: ${problem}`),
});

let failed = false;
for (const link of links) {
  process.stdout.write(`\n${link}\n`);
  try {
    const r = await resolver.resolve(link);
    if (r.kind === "playlist")
      console.log(
        `  ok: playlist "${r.title}", ${String(r.videos.length)} videos${r.truncated ? " (more exist)" : ""}, read from ${r.source === "api" ? "the Data API" : "public pages"}`,
      );
    else
      console.log(
        `  ok: video "${r.video.title || "(title unknown)"}", ${r.video.durationSec === null ? "length unknown" : `${String(r.video.durationSec)} s`}${r.video.embeddable ? "" : `, NOT usable: ${r.video.problem ?? ""}`}`,
      );
  } catch (e) {
    failed = true;
    console.log(
      `  FAILED: ${e instanceof YoutubeResolveError ? `${e.code}: ${e.message}` : String(e)}`,
    );
  }
}

const health = resolver.health?.();
console.log(
  `\nResult: ${health?.mode === "api" ? "the exact Data API is working." : "reading public pages."}${
    health?.apiProblem === undefined ? "" : ` Fix the key: ${health.apiProblem}`
  }`,
);
process.exit(failed ? 1 : 0);
