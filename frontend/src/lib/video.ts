import { adminApi } from "./admin";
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
  youtube: { exact: boolean };
  uploads: { enabled: boolean; maxBytes: number; types: string[] };
}

export const resolveYoutube = (url: string): Promise<ApiResult<Resolution>> =>
  adminApi.post<Resolution>("/youtube/resolve", { url });

// ---------------------------------------------------------------- lessons built from resolved videos

/** One lesson as the importer shows it: editable before anything is saved. */
export interface DraftLesson {
  key: string;
  title: string;
  summary: string;
  video: { provider: "youtube"; videoId: string; durationSec: number } | null;
  thumbnailUrl: string;
  channel: string;
  /** A fact the person still has to supply or confirm (length unknown, embedding blocked...). */
  problem?: string | undefined;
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
  !(d.problem !== undefined && d.problem.startsWith("This video"));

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
    video: d.video as NonNullable<DraftLesson["video"]>,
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

/** Reads the length from the file itself in the browser, so nobody has to type it. */
export function readVideoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement("video");
    const done = (value: number | null) => {
      URL.revokeObjectURL(url);
      el.removeAttribute("src");
      el.load();
      resolve(value);
    };
    el.preload = "metadata";
    el.onloadedmetadata = () =>
      done(Number.isFinite(el.duration) && el.duration >= 1 ? Math.round(el.duration) : null);
    el.onerror = () => done(null);
    setTimeout(() => done(null), 15_000);
    el.src = url;
  });
}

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
