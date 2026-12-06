import { adminApi, extractYouTubeId, failureMessage } from "./admin";
import type { ApiResult } from "./api";

/**
 * Helpers behind "paste a link and it fills itself in" and "upload a video".
 * The server does the heavy lifting (backend/src/modules/media); this file shapes the answers for the forms.
 */

// ---------------------------------------------------------------- what the server tells us

export interface ResolvedVideo {
  videoId: string;
  title: string;
  description: string;
  durationSec: number | null;
  thumbnailUrl: string;
  channel: string;
  embeddable: boolean;
  problem?: string;
  /** YouTube would not answer, so nothing was checked: the person types the title and length. */
  unverified?: boolean;
}

export type Resolution =
  | { kind: "video"; video: ResolvedVideo; playlistId?: string }
  | {
      kind: "playlist";
      playlistId: string;
      title: string;
      channel: string;
      videos: ResolvedVideo[];
      truncated: boolean;
      source: "api" | "public";
    };

export interface MediaStatus {
  youtube: {
    /** True when the YouTube Data API key is set and working. */
    exact: boolean;
    mode?: "api" | "public";
    apiConfigured?: boolean;
    /** Why a configured key is not working, in plain words. */
    apiProblem?: string;
  };
  uploads: {
    enabled: boolean;
    maxBytes: number;
    types: string[];
    /** The API settings still to be filled in when uploads are off. */
    missing?: string[];
  };
}

export interface StorageCheck {
  ok: boolean;
  steps: { step: "write" | "read" | "remove"; ok: boolean }[];
}

export const resolveYoutube = (url: string): Promise<ApiResult<Resolution>> =>
  adminApi.post<Resolution>("/youtube/resolve", { url });

// ---------------------------------------------------------------- lessons built from resolved videos

/** The video a draft lesson will be saved with: a YouTube video, or a file already sent to storage. */
export type DraftVideo =
  | { provider: "youtube"; videoId: string; durationSec: number }
  | {
      provider: "upload";
      objectKey: string;
      contentType: "video/mp4" | "video/webm" | "video/quicktime";
      sizeBytes: number;
      durationSec: number;
    };

/** One lesson as the importer shows it: editable before anything is saved. */
export interface DraftLesson {
  key: string;
  title: string;
  summary: string;
  video: DraftVideo | null;
  /** A YouTube picture, a frame taken from the file in the browser, or empty. */
  thumbnailUrl: string;
  channel: string;
  /** A fact the person still has to supply or confirm (length unknown, embedding blocked...). */
  problem?: string | undefined;
  /** Set while a file is being sent, and after a send failed. */
  upload?:
    | { state: "uploading" | "failed"; progress: number; fileName: string; message?: string }
    | undefined;
}

/** A short plain-text summary from a long YouTube description: its first sentence, with links removed. */
export function summaryFrom(description: string, max = 200): string {
  const clean = description
    .replace(/https?:\/\/\S+/g, "")
    .replace(/#\w+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length < 12) return "";
  const sentence = /^(.{12,}?[.!?])(\s|$)/.exec(clean)?.[1] ?? clean;
  if (sentence.length <= max) return sentence;
  return `${sentence.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

/** YouTube titles often carry decoration: "Lesson 3 | Git basics | MDL Academy". Keeps the useful part. */
export function tidyTitle(title: string, channel = ""): string {
  let t = title.replace(/\s+/g, " ").trim();
  if (channel !== "") {
    const escaped = channel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    t = t.replace(new RegExp(`\\s*[|\\-–—•]\\s*${escaped}\\s*$`, "i"), "");
  }
  return t.slice(0, 120);
}

export function draftFromVideo(v: ResolvedVideo, key: string): DraftLesson {
  const duration =
    v.durationSec !== null && v.durationSec >= 1 ? Math.min(v.durationSec, 14_400) : null;
  const problem = !v.embeddable
    ? (v.problem ?? "This video cannot be embedded.")
    : v.unverified === true && v.title.trim() === ""
      ? "YouTube did not share this video's details. Type the title and the length (for example 12:30)."
      : duration === null
        ? "Length unknown: enter it, for example 12:30."
        : undefined;
  return {
    key,
    title: tidyTitle(v.title, v.channel),
    summary: summaryFrom(v.description),
    video: { provider: "youtube", videoId: v.videoId, durationSec: duration ?? 0 },
    thumbnailUrl: v.thumbnailUrl,
    channel: v.channel,
    ...(problem === undefined ? {} : { problem }),
  };
}

/** True when a draft can be saved as it is. */
export const isReady = (d: DraftLesson): boolean =>
  d.title.trim() !== "" &&
  d.video !== null &&
  d.video.durationSec >= 1 &&
  d.upload === undefined &&
  !(d.problem !== undefined && d.problem.startsWith("This video"));

/**
 * What to add when a link could be recognised but YouTube could not be read (busy, or refusing this server):
 * the video is kept as a draft with its picture, and the person types the title and length. Playlists cannot be
 * kept this way because their videos are not known.
 */
export function draftFromLink(link: string, key: string): DraftLesson | null {
  const id = extractYouTubeId(link);
  if (id === null) return null;
  return {
    key,
    title: "",
    summary: "",
    video: { provider: "youtube", videoId: id, durationSec: 0 },
    thumbnailUrl: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    channel: "",
    problem: "Added without reading YouTube. Type the title and the length (for example 12:30).",
  };
}

/** "03_Intro-to-Git_final.mp4" becomes "Intro to Git final": a starting title for an uploaded file. */
export function titleFromFileName(name: string): string {
  const base = name
    .replace(/\.[A-Za-z0-9]{2,5}$/, "")
    .replace(/^\s*(?:lesson|part|video)?[\s_-]*\d{1,3}[\s._)-]+(?=\D)/i, "")
    .replace(/[_.]+/g, " ")
    .replace(/(?<=\p{L})-(?=\p{L})/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (base === "") return "";
  return (base.charAt(0).toUpperCase() + base.slice(1)).slice(0, 120);
}

/** "1 h 12 min", "8 min", "45 s": for totals people read at a glance. */
export function formatTotal(seconds: number): string {
  if (seconds < 60) return `${String(Math.max(0, Math.round(seconds)))} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${String(minutes)} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${String(h)} h` : `${String(h)} h ${String(m)} min`;
}

/** Splits pasted text into addresses: one per line, or separated by spaces or commas. */
export function splitLinks(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of text.split(/[\s,;]+/)) {
    const link = part.trim();
    if (link === "" || seen.has(link)) continue;
    seen.add(link);
    out.push(link);
  }
  return out.slice(0, 100);
}

/** Wire format for the quick-create and bulk endpoints. */
export function toQuickLesson(d: DraftLesson, required = true) {
  return {
    title: d.title.trim(),
    ...(d.summary.trim() === "" ? {} : { summary: d.summary.trim() }),
    video: d.video as DraftVideo,
    required,
  };
}

// ---------------------------------------------------------------- upload

export const UPLOAD_TYPES: Record<string, string> = {
  "video/mp4": ".mp4",
  "video/webm": ".webm",
  "video/quicktime": ".mov",
};

export function formatBytes(bytes: number): string {
  if (bytes < 1_048_576) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1_073_741_824) return `${(bytes / 1_048_576).toFixed(bytes < 10_485_760 ? 1 : 0)} MB`;
  return `${(bytes / 1_073_741_824).toFixed(1)} GB`;
}

/** Why a chosen file cannot be used, or null when it is fine. */
export function checkFile(file: { type: string; size: number }, maxBytes: number): string | null {
  if (!(file.type in UPLOAD_TYPES)) return "Use an MP4, WebM or MOV video.";
  if (file.size < 1) return "That file is empty.";
  if (file.size > maxBytes)
    return `That video is ${formatBytes(file.size)}. The limit is ${formatBytes(maxBytes)}: compress it, or put it on YouTube and paste the link.`;
  return null;
}

export interface VideoFileMeta {
  /** Whole seconds, or null when this browser cannot read the file (an unusual codec, say). */
  durationSec: number | null;
  /** A small JPEG taken from near the start, as a data address, for the lesson's picture. */
  posterUrl: string | null;
}

/**
 * Reads the length (and a picture) from the file itself in the browser, so nobody has to type it.
 * Never rejects and never hangs: after 15 seconds it gives up with what it has.
 */
export function readVideoMeta(file: File): Promise<VideoFileMeta> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement("video");
    let durationSec: number | null = null;
    let finished = false;
    const done = (posterUrl: string | null) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      el.removeAttribute("src");
      el.load();
      resolve({ durationSec, posterUrl });
    };
    const timer = setTimeout(() => done(null), 15_000);
    el.preload = "metadata";
    el.muted = true;
    el.playsInline = true;
    el.onerror = () => done(null);
    el.onloadedmetadata = () => {
      durationSec =
        Number.isFinite(el.duration) && el.duration >= 1 ? Math.round(el.duration) : null;
      if (durationSec === null) return done(null);
      // A frame a little way in is better than the (often black) first one.
      el.currentTime = Math.min(2, el.duration * 0.1);
    };
    el.onseeked = () => {
      try {
        const canvas = document.createElement("canvas");
        const width = 320;
        const height = Math.round((width * (el.videoHeight || 9)) / (el.videoWidth || 16));
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d")?.drawImage(el, 0, 0, width, height);
        done(canvas.toDataURL("image/jpeg", 0.72));
      } catch {
        done(null);
      }
    };
    el.src = url;
  });
}

/** Just the length. Kept for callers that need nothing else. */
export const readVideoDuration = async (file: File): Promise<number | null> =>
  (await readVideoMeta(file)).durationSec;

export interface UploadTicket {
  objectKey: string;
  uploadUrl: string;
  headers: Record<string, string>;
}

/** Sends the file straight to the private bucket, with progress. Resolves true when the bucket accepted it. */
export function putFile(
  ticket: UploadTicket,
  file: File,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<boolean> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", ticket.uploadUrl);
    for (const [k, v] of Object.entries(ticket.headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => resolve(false);
    xhr.onabort = () => resolve(false);
    signal?.addEventListener("abort", () => xhr.abort());
    xhr.send(file);
  });
}

export type UploadOutcome =
  | { ok: true; video: Extract<DraftVideo, { provider: "upload" }> }
  | { ok: false; message: string; cancelled?: boolean };

/**
 * The whole path of one file: check it, ask the API for a one-object address, send it straight to storage, and
 * hand back the video to save with the lesson. Always resolves; `message` says what to do when it did not work.
 */
export async function uploadVideoFile(input: {
  file: File;
  maxBytes: number;
  durationSec: number | null;
  onProgress: (fraction: number) => void;
  signal?: AbortSignal;
}): Promise<UploadOutcome> {
  const { file, maxBytes, durationSec, onProgress, signal } = input;
  const why = checkFile(file, maxBytes);
  if (why !== null) return { ok: false, message: why };
  if (durationSec === null || durationSec < 1)
    return {
      ok: false,
      message: "The length of this video could not be read in this browser. Try an MP4 (H.264).",
    };
  const ticket = await adminApi.post<UploadTicket>("/media/video-upload", {
    contentType: file.type,
    sizeBytes: file.size,
  });
  if (!ticket.ok) return { ok: false, message: failureMessage(ticket) };
  const sent = await putFile(ticket.data, file, onProgress, signal);
  if (signal?.aborted === true) return { ok: false, message: "Upload cancelled.", cancelled: true };
  if (!sent)
    return {
      ok: false,
      message:
        "The upload did not finish. Check your connection and try again. If it keeps failing, ask the technical owner to check the storage CORS rule (docs/14-media-storage.md).",
    };
  return {
    ok: true,
    video: {
      provider: "upload",
      objectKey: ticket.data.objectKey,
      contentType: file.type as Extract<DraftVideo, { provider: "upload" }>["contentType"],
      sizeBytes: file.size,
      durationSec: Math.min(durationSec, 14_400),
    },
  };
}
