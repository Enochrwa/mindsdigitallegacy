import { useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import {
  ArrowDown,
  ArrowUp,
  CirclePlay,
  ClipboardPaste,
  Clock,
  CloudUpload,
  Film,
  HardDriveUpload,
  ListVideo,
  Loader2,
  RotateCcw,
  Sparkles,
  TriangleAlert,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  failureMessage,
  formatDuration,
  moveItem,
  parseDuration,
  useAdminQuery,
} from "@/lib/admin";
import {
  checkFile,
  draftFromLink,
  draftFromVideo,
  formatBytes,
  formatTotal,
  isReady,
  readVideoMeta,
  resolveYoutube,
  splitLinks,
  titleFromFileName,
  UPLOAD_TYPES,
  uploadVideoFile,
} from "@/lib/video";
import type { DraftLesson, MediaStatus } from "@/lib/video";
import { UploadSetup } from "./MediaSetup";
import { inputCls } from "./ui";

export interface ImportSource {
  /** Playlist or first video title, offered as the course title. */
  title: string;
  channel: string;
}

let counter = 0;
const nextKey = (): string => `d${String((counter += 1))}`;
const UPLOADS_AT_ONCE = 2;

type Tab = "youtube" | "upload";

/**
 * Where a course's videos come from: paste YouTube links (a playlist adds every video) or drop video files.
 * Both end up in one editable list, so a course can mix them. Nothing is saved here: the parent decides what
 * to do with the lessons (a new course, or more lessons in a course).
 */
export function VideoImporter({
  items,
  onItems,
  onSource,
}: {
  items: DraftLesson[];
  onItems: Dispatch<SetStateAction<DraftLesson[]>>;
  onSource?: (source: ImportSource) => void;
}) {
  const [tab, setTab] = useState<Tab>("youtube");
  const status = useAdminQuery<MediaStatus>("/media/status");
  const files = useRef(new Map<string, File>());
  const aborts = useRef(new Map<string, AbortController>());
  const queue = useRef<string[]>([]);
  const running = useRef(0);
  const maxBytes = useRef(0);
  maxBytes.current = status.data?.uploads.maxBytes ?? 0;

  // Leaving the dialog stops what is still being sent.
  useEffect(() => {
    const live = aborts.current;
    return () => live.forEach((a) => a.abort());
  }, []);

  const patch = (key: string, change: (d: DraftLesson) => DraftLesson) =>
    onItems((prev) => prev.map((d) => (d.key === key ? change(d) : d)));

  const pump = () => {
    while (running.current < UPLOADS_AT_ONCE && queue.current.length > 0) {
      const key = queue.current.shift() as string;
      const file = files.current.get(key);
      if (file === undefined) continue;
      running.current += 1;
      void send(key, file).finally(() => {
        running.current -= 1;
        pump();
      });
    }
  };

  const send = async (key: string, file: File) => {
    const control = new AbortController();
    aborts.current.set(key, control);
    patch(key, (d) => ({
      ...d,
      upload: { state: "uploading", progress: 0, fileName: file.name },
    }));
    const meta = await readVideoMeta(file);
    if (meta.posterUrl !== null)
      patch(key, (d) => ({ ...d, thumbnailUrl: meta.posterUrl as string }));
    const outcome = await uploadVideoFile({
      file,
      maxBytes: maxBytes.current,
      durationSec: meta.durationSec,
      signal: control.signal,
      onProgress: (progress) =>
        patch(key, (d) =>
          d.upload === undefined ? d : { ...d, upload: { ...d.upload, progress } },
        ),
    });
    aborts.current.delete(key);
    if (outcome.ok) {
      files.current.delete(key);
      patch(key, (d) => ({ ...d, video: outcome.video, upload: undefined, problem: undefined }));
    } else if (outcome.cancelled === true) {
      files.current.delete(key);
      onItems((prev) => prev.filter((d) => d.key !== key));
    } else {
      patch(key, (d) => ({
        ...d,
        upload: {
          state: "failed",
          progress: 0,
          fileName: file.name,
          message: outcome.message,
        },
      }));
    }
  };

  const retry = (key: string) => {
    queue.current.push(key);
    patch(key, (d) =>
      d.upload === undefined
        ? d
        : { ...d, upload: { ...d.upload, state: "uploading", progress: 0 } },
    );
    pump();
  };
  const remove = (key: string) => {
    aborts.current.get(key)?.abort();
    files.current.delete(key);
    queue.current = queue.current.filter((k) => k !== key);
    onItems((prev) => prev.filter((d) => d.key !== key));
  };

  /** Adds a row per file straight away, then sends them two at a time. Returns what was refused and why. */
  const takeFiles = (picked: File[]): string[] => {
    const refused: string[] = [];
    const rows: DraftLesson[] = [];
    for (const file of picked) {
      const why = checkFile(file, maxBytes.current);
      if (why !== null) {
        refused.push(`${file.name}: ${why}`);
        continue;
      }
      const key = nextKey();
      files.current.set(key, file);
      queue.current.push(key);
      rows.push({
        key,
        title: titleFromFileName(file.name),
        summary: "",
        video: null,
        thumbnailUrl: "",
        channel: "",
        upload: { state: "uploading", progress: 0, fileName: file.name },
      });
    }
    if (rows.length > 0) {
      onItems((prev) => [...prev, ...rows]);
      pump();
    }
    return refused;
  };

  const tabs = [
    ["youtube", "YouTube links", CirclePlay],
    ["upload", "Upload files", CloudUpload],
  ] as const;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
        <div
          role="tablist"
          aria-label="Where the videos are"
          className="mb-4 inline-flex rounded-lg bg-muted p-1"
        >
          {tabs.map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-sm font-medium transition ${
                tab === id
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden />
              {label}
            </button>
          ))}
        </div>
        {tab === "youtube" ? (
          <YoutubePane
            items={items}
            onItems={onItems}
            {...(onSource ? { onSource } : {})}
            status={status.data}
          />
        ) : (
          <UploadPane status={status.data} loading={status.isPending} onFiles={takeFiles} />
        )}
      </div>

      {items.length > 0 && (
        <DraftList items={items} onItems={onItems} onRetry={retry} onRemove={remove} />
      )}
    </div>
  );
}

// ------------------------------------------------------------------ YouTube

function YoutubePane({
  items,
  onItems,
  onSource,
  status,
}: {
  items: DraftLesson[];
  onItems: Dispatch<SetStateAction<DraftLesson[]>>;
  onSource?: (source: ImportSource) => void;
  status: MediaStatus | undefined;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<string[]>([]);
  const [offer, setOffer] = useState<string | null>(null);
  /** Links YouTube could not be read for, that can still be added by typing the title and length. */
  const [manual, setManual] = useState<string[]>([]);

  const read = async (raw: string) => {
    const links = splitLinks(raw);
    if (links.length === 0) return;
    setBusy(true);
    setNotes([]);
    setOffer(null);
    setManual([]);
    const added: DraftLesson[] = [];
    const problems: string[] = [];
    const retryable: string[] = [];
    const have = new Set(
      items.map((i) => (i.video?.provider === "youtube" ? i.video.videoId : "")),
    );
    let source: ImportSource | null = null;
    for (const link of links) {
      const result = await resolveYoutube(link);
      const short = link.length > 48 ? `${link.slice(0, 45)}…` : link;
      if (!result.ok) {
        problems.push(`${short}: ${failureMessage(result)}`);
        if (draftFromLink(link, "x") !== null) retryable.push(link);
        continue;
      }
      const r = result.data;
      if (r.kind === "playlist") {
        source ??= { title: r.title, channel: r.channel };
        for (const v of r.videos) {
          if (have.has(v.videoId)) continue;
          have.add(v.videoId);
          added.push(draftFromVideo(v, nextKey()));
        }
        if (r.truncated)
          problems.push(
            r.source === "public"
              ? `Only the first ${String(r.videos.length)} videos of the playlist could be read. Add the rest later with “Add videos” on the course.`
              : "The playlist has more than 100 videos. The first 100 were read; add the rest later with “Add videos” on the course.",
          );
      } else {
        if (have.has(r.video.videoId)) {
          problems.push("That video is already in the list.");
          continue;
        }
        have.add(r.video.videoId);
        source ??= { title: r.video.title, channel: r.video.channel };
        added.push(draftFromVideo(r.video, nextKey()));
        if (r.playlistId !== undefined && links.length === 1)
          setOffer(`https://www.youtube.com/playlist?list=${r.playlistId}`);
      }
    }
    if (added.length > 0) {
      const first = items.length === 0;
      onItems((prev) => {
        const known = new Set(
          prev.map((i) => (i.video?.provider === "youtube" ? i.video.videoId : "")),
        );
        return [
          ...prev,
          ...added.filter((a) => a.video?.provider !== "youtube" || !known.has(a.video.videoId)),
        ];
      });
      if (source && first) onSource?.(source);
      setText("");
    }
    setNotes(problems);
    setManual(retryable);
    setBusy(false);
  };

  const addManually = () => {
    const rows = manual.flatMap((l) => {
      const d = draftFromLink(l, nextKey());
      return d === null ? [] : [d];
    });
    onItems((prev) => [...prev, ...rows]);
    setManual([]);
    setNotes([]);
    setText("");
  };

  return (
    <div className="space-y-3">
      <label className="block text-sm font-medium" htmlFor="yt-links">
        <span className="flex items-center gap-2">
          <ClipboardPaste className="h-4 w-4 text-gold-text" aria-hidden />
          Paste video or playlist links
        </span>
      </label>
      <textarea
        id="yt-links"
        className={`${inputCls} mt-0 min-h-[5.5rem] font-mono`}
        placeholder={
          "A playlist link adds every video in it:\nhttps://www.youtube.com/playlist?list=…\n\nOr paste several video links, one per line."
        }
        value={text}
        spellCheck={false}
        onChange={(e) => setText(e.target.value)}
        onPaste={(e) => {
          // Pasting is the main action: start reading straight away, no extra click.
          const pasted = e.clipboardData.getData("text");
          if (splitLinks(pasted).length > 0 && text.trim() === "") {
            e.preventDefault();
            setText(pasted);
            void read(pasted);
          }
        }}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          size="sm"
          variant="gold"
          disabled={busy || splitLinks(text).length === 0}
          onClick={() => void read(text)}
        >
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}
          {busy ? "Reading YouTube…" : "Fetch videos"}
        </Button>
        <span className="text-xs text-muted-foreground">
          Titles, lengths and pictures are filled in automatically.
        </span>
      </div>

      {status?.youtube.apiProblem !== undefined && (
        <p className="flex items-start gap-2 rounded-lg bg-muted p-2.5 text-xs text-muted-foreground">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold-text" aria-hidden />
          <span>
            The YouTube API key is not working, so videos are read from public pages. Lengths may
            need a check. Technical owner: {status.youtube.apiProblem}
          </span>
        </p>
      )}

      {offer && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-accent/40 bg-accent/10 p-3 text-sm">
          <ListVideo className="h-4 w-4 shrink-0" aria-hidden />
          <span className="flex-1">This video is part of a playlist. Import all of it?</span>
          <Button type="button" size="sm" variant="gold" onClick={() => void read(offer)}>
            Import the playlist
          </Button>
        </div>
      )}

      {notes.length > 0 && (
        <div
          className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
          role="alert"
        >
          <ul className="space-y-1">
            {notes.map((n) => (
              <li key={n} className="flex items-start gap-2">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {n}
              </li>
            ))}
          </ul>
          {manual.length > 0 && (
            <Button type="button" size="sm" variant="outline" onClick={addManually}>
              Add {manual.length === 1 ? "this video" : `these ${String(manual.length)} videos`}{" "}
              anyway and type the details
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ upload

function UploadPane({
  status,
  loading,
  onFiles,
}: {
  status: MediaStatus | undefined;
  loading: boolean;
  onFiles: (files: File[]) => string[];
}) {
  const [dragging, setDragging] = useState(false);
  const [refused, setRefused] = useState<string[]>([]);
  const picker = useRef<HTMLInputElement>(null);

  if (loading)
    return <p className="text-sm text-muted-foreground">Checking what is switched on…</p>;
  if (status === undefined || !status.uploads.enabled)
    return <UploadSetup missing={status?.uploads.missing} />;

  const take = (list: FileList | null) => {
    if (list === null || list.length === 0) return;
    setRefused(onFiles([...list]));
  };

  return (
    <div className="space-y-2">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          take(e.dataTransfer.files);
        }}
        className={`grid place-items-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition ${
          dragging ? "border-accent bg-accent/10" : "border-border bg-muted/30"
        }`}
      >
        <span className="grid h-12 w-12 place-items-center rounded-xl bg-primary text-accent">
          <HardDriveUpload className="h-6 w-6" aria-hidden />
        </span>
        <p className="mt-3 text-sm font-semibold">Drop videos here</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          MP4, WebM or MOV, up to {formatBytes(status.uploads.maxBytes)} each. Lengths and pictures
          are read from the files.
        </p>
        <Button
          type="button"
          size="sm"
          variant="gold"
          className="mt-3"
          onClick={() => picker.current?.click()}
        >
          Choose files
        </Button>
        <input
          ref={picker}
          type="file"
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-label="Choose video files"
          accept={Object.keys(UPLOAD_TYPES).join(",")}
          onChange={(e) => {
            take(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
      {refused.length > 0 && (
        <ul className="space-y-1 text-sm text-destructive" role="alert">
          {refused.map((r) => (
            <li key={r} className="flex items-start gap-2">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {r}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ the list

function DraftList({
  items,
  onItems,
  onRetry,
  onRemove,
}: {
  items: DraftLesson[];
  onItems: Dispatch<SetStateAction<DraftLesson[]>>;
  onRetry: (key: string) => void;
  onRemove: (key: string) => void;
}) {
  const total = items.reduce((n, i) => n + (i.video?.durationSec ?? 0), 0);
  const patch = (key: string, change: Partial<DraftLesson>) =>
    onItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...change } : i)));
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="font-medium" aria-live="polite">
          {items.length} {items.length === 1 ? "lesson" : "lessons"}
          {total > 0 && (
            <span className="font-normal text-muted-foreground">
              {" "}
              · {formatTotal(total)} of video
            </span>
          )}
        </p>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => items.forEach((i) => onRemove(i.key))}
        >
          Clear all
        </Button>
      </div>
      <ol className="space-y-2">
        {items.map((d, index) => (
          <LessonRow
            key={d.key}
            index={index}
            last={index === items.length - 1}
            d={d}
            onPatch={(c) => patch(d.key, c)}
            onMove={(dir) => onItems((prev) => moveItem(prev, index, dir))}
            onRemove={() => onRemove(d.key)}
            onRetry={() => onRetry(d.key)}
          />
        ))}
      </ol>
    </div>
  );
}

function LessonRow({
  d,
  index,
  last,
  onPatch,
  onMove,
  onRemove,
  onRetry,
}: {
  d: DraftLesson;
  index: number;
  last: boolean;
  onPatch: (change: Partial<DraftLesson>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  onRetry: () => void;
}) {
  const [length, setLength] = useState(
    d.video && d.video.durationSec > 0 ? formatDuration(d.video.durationSec) : "",
  );
  const isUpload = d.video?.provider === "upload" || d.upload !== undefined;
  const needsLength = d.video?.provider === "youtube" && d.video.durationSec < 1;
  const blocked = d.problem?.startsWith("This video") === true;
  const ready = isReady(d);
  const sending = d.upload?.state === "uploading";
  const failed = d.upload?.state === "failed";
  const percent = Math.round((d.upload?.progress ?? 0) * 100);
  return (
    <li
      className={`flex gap-3 rounded-xl border bg-card p-2.5 shadow-sm ${
        blocked || failed
          ? "border-destructive/40"
          : ready
            ? "border-border"
            : "border-amber-500/50"
      }`}
    >
      <div className="relative shrink-0">
        {d.thumbnailUrl !== "" ? (
          <img
            src={d.thumbnailUrl}
            alt=""
            width={128}
            height={72}
            loading="lazy"
            referrerPolicy="no-referrer"
            className="h-[72px] w-32 rounded-lg bg-muted object-cover"
          />
        ) : (
          <span className="grid h-[72px] w-32 place-items-center rounded-lg bg-primary/10 text-primary">
            <Film className="h-7 w-7" aria-hidden />
          </span>
        )}
        <span className="absolute left-1 top-1 grid h-5 min-w-5 place-items-center rounded bg-black/70 px-1 text-[11px] font-semibold text-white">
          {index + 1}
        </span>
        {d.video && d.video.durationSec > 0 && (
          <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1 text-[11px] font-medium text-white">
            {formatDuration(d.video.durationSec)}
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <input
          aria-label={`Lesson ${String(index + 1)} title`}
          className={`${inputCls} mt-0 font-medium ${d.title.trim() === "" ? "border-amber-500/60" : ""}`}
          placeholder="Lesson title"
          value={d.title}
          maxLength={120}
          onChange={(e) => onPatch({ title: e.target.value })}
        />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            {isUpload ? (
              <HardDriveUpload className="h-3 w-3" aria-hidden />
            ) : (
              <CirclePlay className="h-3 w-3" aria-hidden />
            )}
            {isUpload
              ? d.video?.provider === "upload"
                ? `Uploaded · ${formatBytes(d.video.sizeBytes)}`
                : "Upload"
              : "YouTube"}
          </span>
          {needsLength && (
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Clock className="h-3.5 w-3.5" aria-hidden /> Length
              <input
                aria-label={`Lesson ${String(index + 1)} length`}
                className={`${inputCls} mt-0 w-20 py-1 text-xs`}
                placeholder="12:30"
                value={length}
                inputMode="numeric"
                onChange={(e) => {
                  setLength(e.target.value);
                  const sec = parseDuration(e.target.value);
                  if (sec !== null && d.video?.provider === "youtube")
                    onPatch({ video: { ...d.video, durationSec: sec }, problem: undefined });
                }}
              />
            </label>
          )}
          {d.channel && <span className="text-xs text-muted-foreground">{d.channel}</span>}
          {d.problem && !(needsLength && !blocked && length !== "") && (
            <span className={`text-xs ${blocked ? "text-destructive" : "text-amber-700"}`}>
              {d.problem}
            </span>
          )}
        </div>
        {sending && (
          <div className="flex items-center gap-2" role="status" aria-live="polite">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-accent transition-[width]"
                style={{ width: `${String(percent)}%` }}
              />
            </div>
            <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">
              {percent}%
            </span>
          </div>
        )}
        {failed && (
          <p className="flex flex-wrap items-center gap-2 text-xs text-destructive" role="alert">
            <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1">{d.upload?.message}</span>
            <Button type="button" size="sm" variant="outline" onClick={onRetry}>
              <RotateCcw aria-hidden /> Try again
            </Button>
          </p>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-center justify-between">
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={
            sending
              ? `Cancel upload of lesson ${String(index + 1)}`
              : `Remove lesson ${String(index + 1)}`
          }
          onClick={onRemove}
        >
          <X aria-hidden />
        </Button>
        <div className="flex">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            disabled={index === 0}
            aria-label={`Move lesson ${String(index + 1)} up`}
            onClick={() => onMove(-1)}
          >
            <ArrowUp aria-hidden />
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            disabled={last}
            aria-label={`Move lesson ${String(index + 1)} down`}
            onClick={() => onMove(1)}
          >
            <ArrowDown aria-hidden />
          </Button>
        </div>
      </div>
    </li>
  );
}
