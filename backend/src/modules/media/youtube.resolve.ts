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
 * Safety: the server only ever contacts youtube.com and googleapis.com, with ids that passed a strict pattern, no
 * redirects, a short timeout and a size cap. A person cannot make the API call any other address.
 */

const PLAYLIST_ID = /^[A-Za-z0-9_-]{10,64}$/;
const MAX_PLAYLIST_VIDEOS = 100;
const FEED_LIMIT = 15;
const TIMEOUT_MS = 8_000;
const MAX_BYTES = 2_000_000;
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

export interface YoutubeResolver {
  resolve(input: string): Promise<Resolution>;
  /** True when the exact Data API is configured (playlists of up to 100 videos, exact lengths). */
  readonly exact: boolean;
}

const thumb = (id: string): string => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

const decodeEntities = (s: string): string =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

export function createYoutubeResolver(
  options: { apiKey?: string | undefined; fetchFn?: typeof fetch } = {},
): YoutubeResolver {
  const fetchFn = options.fetchFn ?? fetch;
  const apiKey = options.apiKey;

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
  async function text(url: string, headers?: Record<string, string>): Promise<string | null> {
    const res = await get(url, headers);
    if (res === null || !res.ok) return null;
    return (await res.text()).slice(0, MAX_BYTES);
  }
  async function json(url: string): Promise<unknown> {
    const res = await get(url);
    if (res === null) throw new YoutubeResolveError("UNAVAILABLE", "Could not reach YouTube.");
    if (!res.ok) {
      if (res.status === 404)
        throw new YoutubeResolveError("NOT_FOUND", "YouTube has no such item.");
      throw new YoutubeResolveError("UNAVAILABLE", `YouTube answered ${String(res.status)}.`);
    }
    return res.json();
  }

  // ------------------------------------------------------------ Data API (exact)
  const api = (path: string, params: Record<string, string>): string => {
    const u = new URL(`https://www.googleapis.com/youtube/v3/${path}`);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    u.searchParams.set("key", apiKey ?? "");
    return u.toString();
  };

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
      const body = (await json(
        api("videos", { part: "snippet,contentDetails,status", id: chunk.join(",") }),
      )) as { items?: ApiVideo[] };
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
      return found !== undefined
        ? [found]
        : [
            {
              videoId: id,
              title: "",
              description: "",
              durationSec: null,
              thumbnailUrl: thumb(id),
              channel: "",
              embeddable: false,
              problem: "This video is private or has been removed.",
            },
          ];
    });
  }

  async function apiPlaylist(playlistId: string): Promise<Resolution> {
    const meta = (await json(api("playlists", { part: "snippet", id: playlistId }))) as {
      items?: { snippet?: { title?: string; channelTitle?: string } }[];
    };
    const first = meta.items?.[0];
    if (first === undefined)
      throw new YoutubeResolveError("NOT_FOUND", "That playlist was not found.");
    const ids: string[] = [];
    let token: string | undefined;
    let truncated = false;
    do {
      const page = (await json(
        api("playlistItems", {
          part: "contentDetails",
          playlistId,
          maxResults: "50",
          ...(token === undefined ? {} : { pageToken: token }),
        }),
      )) as { items?: { contentDetails?: { videoId?: string } }[]; nextPageToken?: string };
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
  async function publicVideo(id: string): Promise<ResolvedVideo> {
    const watch = `https://www.youtube.com/watch?v=${id}`;
    const oembed = await get(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`,
    );
    if (oembed === null) throw new YoutubeResolveError("UNAVAILABLE", "Could not reach YouTube.");
    if (!oembed.ok) {
      const problem =
        oembed.status === 404
          ? "This video was not found. Check the link."
          : oembed.status === 401
            ? "This video is private, or the owner switched embedding off."
            : oembed.status === 403
              ? "The owner does not allow this video to be embedded."
              : `YouTube answered ${String(oembed.status)}.`;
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
    const meta = (await oembed.json()) as { title?: string; author_name?: string };
    // The page carries the length and the description. Failing to read them is fine.
    const page = await text(watch, { "Accept-Language": "en", Cookie: "SOCS=CAI" });
    let durationSec: number | null = null;
    let description = "";
    if (page !== null) {
      const len = /"lengthSeconds":"(\d{1,6})"/.exec(page);
      if (len?.[1] !== undefined) durationSec = Number(len[1]) || null;
      const desc = /"shortDescription":("(?:[^"\\]|\\.)*")/.exec(page);
      if (desc?.[1] !== undefined) {
        try {
          description = String(JSON.parse(desc[1]));
        } catch {
          description = "";
        }
      }
    }
    return {
      videoId: id,
      title: meta.title ?? "",
      description,
      durationSec,
      thumbnailUrl: thumb(id),
      channel: meta.author_name ?? "",
      embeddable: true,
    };
  }

  async function publicPlaylist(playlistId: string): Promise<Resolution> {
    const xml = await text(`https://www.youtube.com/feeds/videos.xml?playlist_id=${playlistId}`);
    if (xml === null)
      throw new YoutubeResolveError(
        "NOT_FOUND",
        "That playlist was not found. Playlists must be public or unlisted.",
      );
    const title = decodeEntities(/<title>([^<]*)<\/title>/.exec(xml)?.[1] ?? "");
    const channel = decodeEntities(/<author>\s*<name>([^<]*)<\/name>/.exec(xml)?.[1] ?? "");
    const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((m) => m[1] ?? "");
    const ids = entries
      .map((e) => /<yt:videoId>([^<]+)<\/yt:videoId>/.exec(e)?.[1] ?? "")
      .filter((id) => YOUTUBE_ID_PATTERN.test(id));
    const unique = [...new Set(ids)].slice(0, FEED_LIMIT);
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
          }));
        }
      }),
    );
    return {
      kind: "playlist",
      playlistId,
      title,
      channel,
      videos,
      // The public feed shows at most the first 15 entries.
      truncated: ids.length >= FEED_LIMIT,
      source: "public",
    };
  }

  return {
    exact: apiKey !== undefined,
    async resolve(input) {
      const link = parseYoutubeLink(input);
      if (link === null)
        throw new YoutubeResolveError(
          "NOT_YOUTUBE",
          "That does not look like a YouTube link. Paste the address of a video or playlist.",
        );
      if (link.kind === "playlist" && link.playlistId !== undefined)
        return apiKey === undefined
          ? publicPlaylist(link.playlistId)
          : apiPlaylist(link.playlistId);
      const id = link.videoId as string;
      const video =
        apiKey === undefined
          ? await publicVideo(id)
          : ((await apiVideos([id]))[0] as ResolvedVideo);
      return {
        kind: "video",
        video,
        ...(link.playlistId === undefined ? {} : { playlistId: link.playlistId }),
      };
    },
  };
}
