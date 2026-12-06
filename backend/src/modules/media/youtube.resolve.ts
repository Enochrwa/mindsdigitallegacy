import { YOUTUBE_ID_PATTERN } from "../courses/courses.types.js";

/**
 * "Paste a YouTube link and the platform does the rest."
 *
 * Staff paste any YouTube address (watch, share, embed, shorts, a playlist). This module works out what it is and
 * fetches what the console would otherwise make a person type: title, description, length, thumbnail and
 * whether the owner allows embedding.
 *
 * Where the facts come from, best first:
 *  1. The YouTube Data API v3, when `YOUTUBE_API_KEY` is set. Exact, supports whole playlists (up to 100 videos).
 *  2. Without a key: YouTube's public oEmbed address (title, author, thumbnail, embeddable or not), the video page
 *     (length and description) and the playlist feed (the first 15 videos). Best effort: when a fact cannot be read
 *     the field is `null` and the console asks the person for it. Nothing here is ever required to publish.
 *
 * When the Data API is configured but Google refuses the call (key restricted to websites, API not enabled, quota
 * used up, ...), the resolver does NOT fail: it remembers why (`health()`, shown in the console) and carries on with
 * the public pages, so pasting a link keeps working while the technical owner fixes the key.
 *
 * Safety: the server only ever contacts youtube.com and googleapis.com, with ids that passed a strict pattern, no
 * redirects, a short timeout and a size cap. A person cannot make the API call any other address.
 */

const PLAYLIST_ID = /^[A-Za-z0-9_-]{10,64}$/;
const MAX_PLAYLIST_VIDEOS = 100;
const FEED_LIMIT = 15;
const TIMEOUT_MS = 8_000;
const MAX_BYTES = 3_000_000;
const PLAYLIST_PAGE_LIMIT = 100;
const LOOKUP_CONCURRENCY = 5;

export interface ResolvedVideo {
  videoId: string;
  title: string;
  /** Plain text, may be long; the console trims it for the lesson summary. Empty when unknown. */
  description: string;
  /** Seconds, or null when YouTube would not tell us. */
  durationSec: number | null;
  thumbnailUrl: string;
  channel: string;
  /** False when the owner blocked embedding or the video is private or removed. */
  embeddable: boolean;
  /** Why it cannot be used, in plain words (only when `embeddable` is false). */
  problem?: string;
  /** True when YouTube would not answer and nothing could be checked: the console asks for the title and length. */
  unverified?: boolean;
}

export type Resolution =
  | {
      kind: "video";
      video: ResolvedVideo;
      /** Set when the pasted link also named a playlist, so the console can offer the whole list instead. */
      playlistId?: string;
    }
  | {
      kind: "playlist";
      playlistId: string;
      title: string;
      channel: string;
      videos: ResolvedVideo[];
      /** True when the playlist has more videos than we read. */
      truncated: boolean;
      /** How the details were read: "api" is exact, "public" is best effort. */
      source: "api" | "public";
    };

export interface ParsedLink {
  videoId?: string;
  playlistId?: string;
  /** What to resolve: a pasted playlist page is a playlist; a watch link is a video even inside a playlist. */
  kind: "video" | "playlist";
}

const HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "youtu.be",
]);

/** Understands every common way a YouTube address is written. Returns null for anything else. */
export function parseYoutubeLink(input: string): ParsedLink | null {
  const text = input.trim();
  if (YOUTUBE_ID_PATTERN.test(text)) return { videoId: text, kind: "video" };
  if (/^(PL|UU|FL|OL|LL)[A-Za-z0-9_-]{8,62}$/.test(text))
    return { playlistId: text, kind: "playlist" };
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (!HOSTS.has(url.hostname.toLowerCase())) return null;

  const parts = url.pathname.split("/").filter(Boolean);
  const list = url.searchParams.get("list") ?? undefined;
  const playlistId = list !== undefined && PLAYLIST_ID.test(list) ? list : undefined;

  let videoId: string | undefined;
  if (url.hostname.toLowerCase() === "youtu.be") videoId = parts[0];
  else if (parts[0] === "watch") videoId = url.searchParams.get("v") ?? undefined;
  else if (["embed", "shorts", "live", "v"].includes(parts[0] ?? "")) videoId = parts[1];
  if (videoId !== undefined && !YOUTUBE_ID_PATTERN.test(videoId)) videoId = undefined;

  if (parts[0] === "playlist" && playlistId !== undefined) return { playlistId, kind: "playlist" };
  if (videoId !== undefined)
    return { videoId, ...(playlistId === undefined ? {} : { playlistId }), kind: "video" };
  if (playlistId !== undefined) return { playlistId, kind: "playlist" };
  return null;
}

/** "PT1H2M3S" to seconds. */
export function isoDurationToSeconds(iso: string): number | null {
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso);
  if (m === null) return null;
  const [, d, h, min, s] = m;
  const total =
    Number(d ?? 0) * 86_400 + Number(h ?? 0) * 3_600 + Number(min ?? 0) * 60 + Number(s ?? 0);
  return total > 0 ? total : null;
}

export class YoutubeResolveError extends Error {
  constructor(
    readonly code: "NOT_YOUTUBE" | "NOT_FOUND" | "UNAVAILABLE",
    message: string,
  ) {
    super(message);
  }
}

export interface YoutubeHealth {
  /** Where facts come from right now: the Data API, or the public pages. */
  mode: "api" | "public";
  /** True when a key is set, even if Google currently refuses it. */
  apiConfigured: boolean;
  /** Plain-words reason the configured key is not working (only when it is not). */
  apiProblem?: string;
}

export interface YoutubeResolver {
  resolve(input: string): Promise<Resolution>;
  /** True when the exact Data API is configured and working (playlists of up to 100 videos, exact lengths). */
  readonly exact: boolean;
  /** What is switched on and whether the key works. Optional so simple fakes stay simple. */
  health?(): YoutubeHealth;
}

const thumb = (id: string): string => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

const decodeEntities = (s: string): string =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

export interface ResolverOptions {
  apiKey?: string | undefined;
  fetchFn?: typeof fetch;
  /** Called when the Data API refuses the key and the public pages take over, with the reason in plain words. */
  onApiProblem?: (problem: string) => void;
}

interface Fetched {
  ok: boolean;
  status: number;
  body: string;
}

/** Google refused a Data API call because of the key or its settings, not because of the video. */
class ApiRejected extends Error {}

/** After a refusal the key is left alone for this long, so every paste does not pay for a doomed call. */
const API_RETRY_MS = 5 * 60_000;

/** Some pages of YouTube answer differently, or not at all, to clients that do not look like a browser. */
const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
  "Accept-Language": "en",
  Cookie: "SOCS=CAI",
};

const BLOCKED_BY_STATUS: Record<number, string> = {
  404: "This video was not found. Check the link.",
  401: "This video is private, or the owner switched embedding off.",
  403: "The owner does not allow this video to be embedded.",
};

const PRIVATE_OR_REMOVED = "This video is private or has been removed.";

/** A JSON string literal captured from page source, decoded. Empty when it cannot be read. */
function literal(raw: string | undefined): string {
  if (raw === undefined) return "";
  try {
    return String(JSON.parse(raw));
  } catch {
    return "";
  }
}

const QUOTED = String.raw`("(?:[^"\\]|\\.)*")`;

/** Turns Google's refusal into a sentence the technical owner can act on. */
export function explainApiFailure(status: number, body: string): string {
  let hint: string;
  try {
    const e = (
      JSON.parse(body) as {
        error?: {
          message?: string;
          status?: string;
          errors?: { reason?: string }[];
          details?: { reason?: string }[];
        };
      }
    ).error;
    hint = [e?.errors?.[0]?.reason, e?.details?.[0]?.reason, e?.status, e?.message]
      .filter((x) => typeof x === "string")
      .join(" ")
      .toLowerCase();
  } catch {
    hint = body.toLowerCase();
  }
  if (/referer|referrer/.test(hint))
    return "The YouTube API key is restricted to websites, but this server sends no website address. In Google Cloud, set the key's application restriction to “None” (or to this server's address).";
  if (/key not valid|keyinvalid|api_key_invalid|api key expired/.test(hint))
    return "The YouTube API key is not valid. Check the YOUTUBE_API_KEY setting.";
  if (/not been used|disabled|accessnotconfigured|service_disabled/.test(hint))
    return "YouTube Data API v3 is not switched on for the Google Cloud project that owns the key.";
  if (/quota|ratelimit|dailylimit/.test(hint))
    return "The daily YouTube API quota is used up. It resets at midnight Pacific time.";
  if (/\bip\b/.test(hint))
    return "The YouTube API key is restricted to other server addresses. Remove the address restriction or add this server.";
  return `Google refused the YouTube API key (HTTP ${String(status)}).`;
}

export function createYoutubeResolver(options: ResolverOptions = {}): YoutubeResolver {
  const fetchFn = options.fetchFn ?? fetch;
  const apiKey = options.apiKey;
  let apiProblem: string | undefined;
  let apiRetryAt = 0;

  async function get(url: string, headers: Record<string, string> = {}): Promise<Response | null> {
    try {
      return await fetchFn(url, {
        headers,
        redirect: "error",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      return null;
    }
  }
  /** A public page as text. Null only when YouTube could not be reached at all. */
  async function pageOf(url: string): Promise<Fetched | null> {
    const res = await get(url, BROWSER_HEADERS);
    if (res === null) return null;
    const body = res.ok ? (await res.text().catch(() => "")).slice(0, MAX_BYTES) : "";
    return { ok: res.ok, status: res.status, body };
  }

  // ------------------------------------------------------------ Data API (exact)
  const api = (path: string, params: Record<string, string>): string => {
    const u = new URL(`https://www.googleapis.com/youtube/v3/${path}`);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    u.searchParams.set("key", apiKey ?? "");
    return u.toString();
  };

  async function apiJson(path: string, params: Record<string, string>): Promise<unknown> {
    const res = await get(api(path, params));
    if (res === null) throw new ApiRejected("Could not reach the YouTube API.");
    if (res.ok) return res.json();
    const body = (await res.text().catch(() => "")).slice(0, 4_000);
    if (res.status === 404 || /playlistNotFound|playlistForbidden/i.test(body))
      throw new YoutubeResolveError(
        "NOT_FOUND",
        "That playlist or video was not found. Playlists must be public or unlisted.",
      );
    throw new ApiRejected(explainApiFailure(res.status, body));
  }

  interface ApiVideo {
    id?: string;
    snippet?: { title?: string; description?: string; channelTitle?: string };
    contentDetails?: { duration?: string };
    status?: { embeddable?: boolean; privacyStatus?: string };
  }

  async function apiVideos(ids: string[]): Promise<ResolvedVideo[]> {
    const out = new Map<string, ResolvedVideo>();
    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50);
      const body = (await apiJson("videos", {
        part: "snippet,contentDetails,status",
        id: chunk.join(","),
      })) as { items?: ApiVideo[] };
      for (const v of body.items ?? []) {
        if (v.id === undefined) continue;
        const embeddable = v.status?.embeddable !== false && v.status?.privacyStatus !== "private";
        out.set(v.id, {
          videoId: v.id,
          title: v.snippet?.title ?? "",
          description: v.snippet?.description ?? "",
          durationSec: isoDurationToSeconds(v.contentDetails?.duration ?? ""),
          thumbnailUrl: thumb(v.id),
          channel: v.snippet?.channelTitle ?? "",
          embeddable,
          ...(embeddable ? {} : { problem: "The owner has switched embedding off." }),
        });
      }
    }
    // Ids YouTube did not return are private or removed.
    return ids.flatMap((id) => {
      const found = out.get(id);
      return found !== undefined ? [found] : [blocked(id, PRIVATE_OR_REMOVED)];
    });
  }

  async function apiPlaylist(playlistId: string): Promise<Resolution> {
    const meta = (await apiJson("playlists", { part: "snippet", id: playlistId })) as {
      items?: { snippet?: { title?: string; channelTitle?: string } }[];
    };
    const first = meta.items?.[0];
    if (first === undefined)
      throw new YoutubeResolveError("NOT_FOUND", "That playlist was not found.");
    const ids: string[] = [];
    let token: string | undefined;
    let truncated = false;
    do {
      const page = (await apiJson("playlistItems", {
        part: "contentDetails",
        playlistId,
        maxResults: "50",
        ...(token === undefined ? {} : { pageToken: token }),
      })) as { items?: { contentDetails?: { videoId?: string } }[]; nextPageToken?: string };
      for (const item of page.items ?? []) {
        const id = item.contentDetails?.videoId;
        if (id !== undefined && YOUTUBE_ID_PATTERN.test(id) && !ids.includes(id)) ids.push(id);
      }
      token = page.nextPageToken;
      if (ids.length >= MAX_PLAYLIST_VIDEOS) {
        truncated = token !== undefined || ids.length > MAX_PLAYLIST_VIDEOS;
        ids.length = Math.min(ids.length, MAX_PLAYLIST_VIDEOS);
        token = undefined;
      }
    } while (token !== undefined);
    return {
      kind: "playlist",
      playlistId,
      title: first.snippet?.title ?? "",
      channel: first.snippet?.channelTitle ?? "",
      videos: await apiVideos(ids),
      truncated,
      source: "api",
    };
  }

  // ------------------------------------------------------------ public pages (best effort)
  function readWatchPage(html: string) {
    const len = /"lengthSeconds":"(\d{1,6})"/.exec(html)?.[1];
    return {
      durationSec: len === undefined ? null : Number(len) || null,
      description: literal(new RegExp(`"shortDescription":${QUOTED}`).exec(html)?.[1]),
      title: literal(
        new RegExp(String.raw`"videoDetails":\{"videoId":"[\w-]{11}","title":${QUOTED}`).exec(
          html,
        )?.[1],
      ),
      channel: literal(new RegExp(`"author":${QUOTED}`).exec(html)?.[1]),
      embeddable: /"playableInEmbed":false/.test(html) ? false : true,
      gone: /"playabilityStatus":\{"status":"ERROR"/.test(html),
    };
  }

  async function publicVideo(id: string): Promise<ResolvedVideo> {
    const watch = `https://www.youtube.com/watch?v=${id}`;
    const [oembed, page] = await Promise.all([
      get(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`),
      pageOf(watch),
    ]);
    if (oembed === null && page === null)
      throw new YoutubeResolveError(
        "UNAVAILABLE",
        "Could not reach YouTube. Try again in a minute.",
      );

    // 404, 401 and 403 from oEmbed are YouTube's way of saying "not this video". Anything else (a busy
    // YouTube, a block of this server's address) says nothing about the video, so it is never held against it.
    const reason = oembed !== null && !oembed.ok ? BLOCKED_BY_STATUS[oembed.status] : undefined;
    if (reason !== undefined) return blocked(id, reason);

    const meta =
      oembed?.ok === true
        ? ((await oembed.json().catch(() => ({}))) as { title?: string; author_name?: string })
        : {};
    const facts = page?.ok === true ? readWatchPage(page.body) : null;
    if (facts?.gone === true) return blocked(id, PRIVATE_OR_REMOVED);
    if (facts?.embeddable === false) return blocked(id, BLOCKED_BY_STATUS[403] as string);

    const title = meta.title ?? facts?.title ?? "";
    const known = title !== "";
    return {
      videoId: id,
      title,
      description: facts?.description ?? "",
      durationSec: facts?.durationSec ?? null,
      thumbnailUrl: thumb(id),
      channel: meta.author_name ?? facts?.channel ?? "",
      embeddable: true,
      ...(known ? {} : { unverified: true }),
    };
  }

  function readFeedMeta(xml: string): { title: string; channel: string; ids: string[] } {
    const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((m) => m[1] ?? "");
    return {
      title: decodeEntities(/<title>([^<]*)<\/title>/.exec(xml)?.[1] ?? ""),
      channel: decodeEntities(/<author>\s*<name>([^<]*)<\/name>/.exec(xml)?.[1] ?? ""),
      ids: entries
        .map((e) => /<yt:videoId>([^<]+)<\/yt:videoId>/.exec(e)?.[1] ?? "")
        .filter((id) => YOUTUBE_ID_PATTERN.test(id)),
    };
  }

  /** The playlist page lists up to 100 videos with their titles and lengths, in order. */
  function readPlaylistPage(html: string): { title: string; videos: ResolvedVideo[] } {
    const chunks = html.split('"playlistVideoRenderer":{').slice(1);
    const seen = new Set<string>();
    const videos: ResolvedVideo[] = [];
    for (const chunk of chunks) {
      const id = /^"videoId":"([A-Za-z0-9_-]{11})"/.exec(chunk)?.[1];
      if (id === undefined || seen.has(id)) continue;
      seen.add(id);
      const part = chunk.slice(0, 8_000);
      const title =
        literal(new RegExp(String.raw`"title":\{"runs":\[\{"text":${QUOTED}`).exec(part)?.[1]) ||
        literal(new RegExp(String.raw`"title":\{"simpleText":${QUOTED}`).exec(part)?.[1]);
      const len = /"lengthSeconds":"(\d{1,6})"/.exec(part)?.[1];
      const gone = /"isPlayable":false/.test(part) || /^\[(Private|Deleted) video\]$/.test(title);
      videos.push({
        videoId: id,
        title: gone ? "" : title,
        description: "",
        durationSec: len === undefined ? null : Number(len) || null,
        thumbnailUrl: thumb(id),
        channel: "",
        embeddable: !gone,
        ...(gone ? { problem: PRIVATE_OR_REMOVED } : {}),
      });
      if (videos.length >= PLAYLIST_PAGE_LIMIT) break;
    }
    const title =
      literal(
        new RegExp(String.raw`"playlistMetadataRenderer":\{"title":${QUOTED}`).exec(html)?.[1],
      ) || decodeEntities(/<meta property="og:title" content="([^"]*)"/.exec(html)?.[1] ?? "");
    return { title, videos };
  }

  async function publicPlaylist(playlistId: string): Promise<Resolution> {
    const [feed, page] = await Promise.all([
      pageOf(`https://www.youtube.com/feeds/videos.xml?playlist_id=${playlistId}`),
      pageOf(`https://www.youtube.com/playlist?list=${playlistId}`),
    ]);
    const meta = feed?.ok === true ? readFeedMeta(feed.body) : null;

    // Best: the playlist page itself (up to 100 videos, with titles and lengths).
    const listed = page?.ok === true ? readPlaylistPage(page.body) : null;
    if (listed !== null && listed.videos.length > 0)
      return {
        kind: "playlist",
        playlistId,
        title: listed.title || meta?.title || "",
        channel: meta?.channel ?? "",
        videos: listed.videos,
        truncated: listed.videos.length >= PLAYLIST_PAGE_LIMIT,
        source: "public",
      };

    // Next: the public feed (the first 15), each video looked up on its own.
    if (meta !== null && meta.ids.length > 0) {
      const unique = [...new Set(meta.ids)].slice(0, FEED_LIMIT);
      const videos = new Array<ResolvedVideo>(unique.length);
      let next = 0;
      await Promise.all(
        Array.from({ length: Math.min(LOOKUP_CONCURRENCY, unique.length) }, async () => {
          while (next < unique.length) {
            const i = next++;
            videos[i] = await publicVideo(unique[i] as string).catch((): ResolvedVideo => ({
              videoId: unique[i] as string,
              title: "",
              description: "",
              durationSec: null,
              thumbnailUrl: thumb(unique[i] as string),
              channel: "",
              embeddable: true,
              unverified: true,
            }));
          }
        }),
      );
      return {
        kind: "playlist",
        playlistId,
        title: meta.title,
        channel: meta.channel,
        videos,
        // The public feed shows at most the first 15 entries.
        truncated: meta.ids.length >= FEED_LIMIT,
        source: "public",
      };
    }

    if (feed === null && page === null)
      throw new YoutubeResolveError(
        "UNAVAILABLE",
        "Could not reach YouTube. Try again in a minute.",
      );
    throw new YoutubeResolveError(
      "NOT_FOUND",
      "That playlist was not found, or has no videos. Playlists must be public or unlisted.",
    );
  }

  // ------------------------------------------------------------ one entry point
  async function resolveWith(link: ParsedLink, useApi: boolean): Promise<Resolution> {
    if (link.kind === "playlist" && link.playlistId !== undefined)
      return useApi ? apiPlaylist(link.playlistId) : publicPlaylist(link.playlistId);
    const id = link.videoId as string;
    const video = useApi ? ((await apiVideos([id]))[0] as ResolvedVideo) : await publicVideo(id);
    return {
      kind: "video",
      video,
      ...(link.playlistId === undefined ? {} : { playlistId: link.playlistId }),
    };
  }

  return {
    get exact() {
      return apiKey !== undefined && apiProblem === undefined;
    },
    health() {
      return {
        mode: apiKey !== undefined && apiProblem === undefined ? "api" : "public",
        apiConfigured: apiKey !== undefined,
        ...(apiProblem === undefined ? {} : { apiProblem }),
      };
    },
    async resolve(input) {
      const link = parseYoutubeLink(input);
      if (link === null)
        throw new YoutubeResolveError(
          "NOT_YOUTUBE",
          "That does not look like a YouTube link. Paste the address of a video or playlist.",
        );
      if (apiKey !== undefined && Date.now() >= apiRetryAt) {
        try {
          const result = await resolveWith(link, true);
          apiProblem = undefined;
          return result;
        } catch (e) {
          if (!(e instanceof ApiRejected)) throw e;
          // The key is the problem, not the link: keep working from the public pages and say why.
          if (apiProblem !== e.message) options.onApiProblem?.(e.message);
          apiProblem = e.message;
          apiRetryAt = Date.now() + API_RETRY_MS;
        }
      }
      try {
        return await resolveWith(link, false);
      } catch (e) {
        if (
          e instanceof YoutubeResolveError &&
          e.code === "UNAVAILABLE" &&
          apiProblem !== undefined
        )
          throw new YoutubeResolveError(
            e.code,
            `${e.message} The YouTube API key is also not working: ${apiProblem}`,
          );
        throw e;
      }
    },
  };
}

function blocked(id: string, problem: string): ResolvedVideo {
  return {
    videoId: id,
    title: "",
    description: "",
    durationSec: null,
    thumbnailUrl: thumb(id),
    channel: "",
    embeddable: false,
    problem,
  };
}
