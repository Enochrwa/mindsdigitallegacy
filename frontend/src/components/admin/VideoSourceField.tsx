import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  ClipboardPaste,
  CloudUpload,
  Film,
  Loader2,
  TriangleAlert,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  adminApi,
  extractYouTubeId,
  failureMessage,
  formatDuration,
  parseDuration,
  useAdminQuery,
} from "@/lib/admin";
import type { LessonVideo } from "@/lib/admin";
import {
  UPLOAD_TYPES,
  checkFile,
  formatBytes,
  putFile,
  readVideoDuration,
  resolveYoutube,
  summaryFrom,
  tidyTitle,
} from "@/lib/video";
import type { MediaStatus, ResolvedVideo, UploadTicket } from "@/lib/video";
import { thumbnailUrl } from "@/lib/youtube";
import { inputCls } from "./ui";

type Mode = "youtube" | "upload";

const clock = (sec: number): string => {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
};

/**
 * One place to attach a video to a lesson. Paste any YouTube link and the title, length and thumbnail appear
 * by themselves; or upload a file and its length is read from the file. The parent only receives a complete,
 * valid video (or null), plus the title and summary YouTube suggested so it can fill empty fields.
 */
export function VideoSourceField({
  value,
  onChange,
  onSuggest,
  onProblem,
}: {
  value: LessonVideo | null;
  onChange: (video: LessonVideo | null) => void;
  /** Title and one-line summary read from YouTube. The parent decides whether to use them. */
  onSuggest?: (s: { title: string; summary: string }) => void;
  /** A reason the field is not complete yet (shown to the person by the parent's validation). */
  onProblem?: (problem: string | null) => void;
}) {
  const status = useAdminQuery<MediaStatus>("/media/status");
  const uploadsOn = status.data?.uploads.enabled === true;
  const [mode, setMode] = useState<Mode>(value?.provider === "upload" ? "upload" : "youtube");

  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <div
        role="tablist"
        aria-label="Video source"
        className="mb-3 inline-flex rounded-lg bg-muted p-1"
      >
        {(
          [
            ["youtube", "YouTube link", ClipboardPaste],
            ["upload", "Upload a file", CloudUpload],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={mode === id}
            onClick={() => setMode(id)}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition ${
              mode === id
                ? "bg-background shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden />
            {label}
          </button>
        ))}
      </div>

      {mode === "youtube" ? (
        <YoutubeInput
          value={value?.provider === "youtube" ? value : null}
          onChange={onChange}
          {...(onSuggest ? { onSuggest } : {})}
          {...(onProblem ? { onProblem } : {})}
        />
      ) : (
        <UploadInput
          value={value?.provider === "upload" ? value : null}
          onChange={onChange}
          enabled={uploadsOn}
          maxBytes={status.data?.uploads.maxBytes ?? 0}
          loading={status.isPending}
          {...(onProblem ? { onProblem } : {})}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------------ YouTube

function YoutubeInput({
  value,
  onChange,
  onSuggest,
  onProblem,
}: {
  value: Extract<LessonVideo, { provider: "youtube" }> | null;
  onChange: (video: LessonVideo | null) => void;
  onSuggest?: (s: { title: string; summary: string }) => void;
  onProblem?: (problem: string | null) => void;
}) {
  const [input, setInput] = useState(value?.videoId ?? "");
  const [info, setInfo] = useState<ResolvedVideo | null>(null);
  const [state, setState] = useState<"idle" | "reading" | "failed">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [lengthText, setLengthText] = useState(value ? clock(value.durationSec) : "");
  const run = useRef(0);
  const initialId = useRef(value?.videoId).current;

  const id = extractYouTubeId(input);
  const manualLength = parseDuration(lengthText);

  // Read the link as soon as it looks like a YouTube address.
  useEffect(() => {
    const text = input.trim();
    if (text === "") {
      setInfo(null);
      setState("idle");
      setMessage(null);
      onProblem?.(null);
      if (value !== null) onChange(null);
      return;
    }
    const ticket = ++run.current;
    setState("reading");
    setMessage(null);
    const timer = setTimeout(() => {
      void (async () => {
        const result = await resolveYoutube(text);
        if (ticket !== run.current) return;
        if (!result.ok) {
          setInfo(null);
          setState("failed");
          setMessage(failureMessage(result));
          // A hiccup while re-reading the video already saved on this lesson must not erase it.
          if (text === initialId) return;
          onProblem?.("Check the YouTube link.");
          onChange(null);
          return;
        }
        if (result.data.kind === "playlist") {
          setInfo(null);
          setState("failed");
          setMessage(
            "That is a playlist. Use “Course from YouTube” on the Courses page to import every video at once, or paste a single video link here.",
          );
          onProblem?.("Paste a single video link.");
          onChange(null);
          return;
        }
        const v = result.data.video;
        setInfo(v);
        setState("idle");
        if (!v.embeddable) {
          setMessage(v.problem ?? "This video cannot be embedded.");
          onProblem?.("This video cannot be used.");
          onChange(null);
          return;
        }
        if (v.durationSec !== null) setLengthText(clock(Math.min(v.durationSec, 14_400)));
        onSuggest?.({ title: tidyTitle(v.title, v.channel), summary: summaryFrom(v.description) });
      })();
    }, 450);
    return () => clearTimeout(timer);
    // The effect is about the typed text only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input]);

  // Whenever we know the video and its length, hand a complete value to the parent.
  useEffect(() => {
    if (id === null || info === null || !info.embeddable) return;
    const seconds = info.durationSec !== null ? Math.min(info.durationSec, 14_400) : manualLength;
    if (seconds === null || seconds < 1) {
      onProblem?.("Enter the video length, for example 12:30.");
      onChange(null);
      return;
    }
    onProblem?.(null);
    onChange({ provider: "youtube", videoId: id, durationSec: manualLength ?? seconds });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, info, manualLength]);

  const needsLength = info !== null && info.embeddable && info.durationSec === null;
  const thumb = id !== null ? thumbnailUrl(id) : null;

  return (
    <div className="space-y-3">
      <label className="block text-sm font-medium">
        Paste the YouTube link
        <input
          className={`${inputCls} font-mono`}
          placeholder="https://www.youtube.com/watch?v=…   or   https://youtu.be/…"
          value={input}
          inputMode="url"
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => setInput(e.target.value)}
        />
        <span className="mt-1 block text-xs font-normal text-muted-foreground">
          Any YouTube address works. The title, length and picture are filled in for you.
        </span>
      </label>

      {state === "reading" && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Reading the video from YouTube…
        </p>
      )}
      {message && (
        <p className="flex items-start gap-2 text-sm text-destructive" role="alert">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {message}
        </p>
      )}

      {thumb && state !== "failed" && (info === null || info.embeddable) && (
        <div className="flex gap-3 rounded-lg border border-border bg-background p-2">
          <img
            src={thumb}
            alt=""
            width={160}
            height={90}
            className="h-[90px] w-[160px] shrink-0 rounded-md object-cover"
            referrerPolicy="no-referrer"
          />
          <div className="min-w-0 flex-1 text-sm">
            {info ? (
              <>
                <p className="line-clamp-2 font-medium">{info.title || "Untitled video"}</p>
                {info.channel && <p className="text-xs text-muted-foreground">{info.channel}</p>}
                <p className="mt-1 flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                  Can be embedded
                  {value ? ` · ${formatDuration(value.durationSec)}` : ""}
                </p>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">Checking…</p>
            )}
          </div>
        </div>
      )}

      {needsLength && (
        <label className="block max-w-[14rem] text-sm font-medium">
          Video length
          <input
            className={inputCls}
            value={lengthText}
            inputMode="numeric"
            placeholder="12:30"
            onChange={(e) => setLengthText(e.target.value)}
          />
          <span className="mt-1 block text-xs font-normal text-muted-foreground">
            YouTube did not share it. Minutes and seconds, like 12:30.
          </span>
        </label>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ upload

function UploadInput({
  value,
  onChange,
  enabled,
  maxBytes,
  loading,
  onProblem,
}: {
  value: Extract<LessonVideo, { provider: "upload" }> | null;
  onChange: (video: LessonVideo | null) => void;
  enabled: boolean;
  maxBytes: number;
  loading: boolean;
  onProblem?: (problem: string | null) => void;
}) {
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => () => abort.current?.abort(), []);

  const take = async (file: File) => {
    setError(null);
    const why = checkFile(file, maxBytes);
    if (why !== null) {
      setError(why);
      return;
    }
    setProgress(0);
    onProblem?.("Wait for the upload to finish.");
    const seconds = await readVideoDuration(file);
    const ticket = await adminApi.post<UploadTicket>("/media/video-upload", {
      contentType: file.type,
      sizeBytes: file.size,
    });
    if (!ticket.ok) {
      setProgress(null);
      setError(failureMessage(ticket));
      onProblem?.("Upload failed.");
      return;
    }
    abort.current = new AbortController();
    const ok = await putFile(ticket.data, file, setProgress, abort.current.signal);
    if (!ok) {
      setProgress(null);
      setError(
        "The upload did not finish. Check your connection and try again. If it keeps failing, ask the technical owner to check the bucket's CORS rule (docs/14-media-storage.md).",
      );
      onProblem?.("Upload failed.");
      return;
    }
    setProgress(null);
    if (seconds === null) {
      setError(
        "The file uploaded, but its length could not be read in this browser. Try an MP4 (H.264).",
      );
      onProblem?.("Could not read the video length.");
      return;
    }
    onProblem?.(null);
    onChange({
      provider: "upload",
      objectKey: ticket.data.objectKey,
      contentType: file.type as Extract<LessonVideo, { provider: "upload" }>["contentType"],
      sizeBytes: file.size,
      durationSec: Math.min(seconds, 14_400),
    });
  };

  if (loading)
    return <p className="text-sm text-muted-foreground">Checking what is switched on…</p>;
  if (!enabled)
    return (
      <div className="rounded-lg border border-dashed border-border bg-muted/40 p-4 text-sm">
        <p className="font-medium">File upload is not switched on yet</p>
        <p className="mt-1 text-muted-foreground">
          Paste a YouTube link instead (recommended). To enable uploads, the technical owner sets up
          media storage as described in docs/14-media-storage.md.
        </p>
      </div>
    );

  if (value !== null && progress === null)
    return (
      <div className="flex items-center gap-3 rounded-lg border border-border bg-background p-3">
        <span className="grid h-12 w-12 place-items-center rounded-lg bg-primary/10 text-primary">
          <Film className="h-6 w-6" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-medium">Video uploaded</p>
          <p className="text-xs text-muted-foreground">
            {formatDuration(value.durationSec)} · {formatBytes(value.sizeBytes)}
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => picker.current?.click()}>
          Replace
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Remove the uploaded video"
          onClick={() => onChange(null)}
        >
          <X aria-hidden />
        </Button>
        <FilePicker inputRef={picker} onFile={(f) => void take(f)} />
      </div>
    );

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
          const f = e.dataTransfer.files[0];
          if (f) void take(f);
        }}
        className={`grid place-items-center rounded-xl border-2 border-dashed p-6 text-center transition ${
          dragging ? "border-accent bg-accent/10" : "border-border bg-background"
        }`}
      >
        {progress === null ? (
          <>
            <CloudUpload className="h-8 w-8 text-muted-foreground" aria-hidden />
            <p className="mt-2 text-sm font-medium">Drop a video here</p>
            <p className="text-xs text-muted-foreground">
              MP4, WebM or MOV, up to {formatBytes(maxBytes)}. The length is read from the file.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="mt-3"
              onClick={() => picker.current?.click()}
            >
              Choose a file
            </Button>
          </>
        ) : (
          <div className="w-full max-w-sm" role="status" aria-live="polite">
            <p className="text-sm font-medium">Uploading… {Math.round(progress * 100)}%</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-accent transition-[width]"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="mt-2"
              onClick={() => abort.current?.abort()}
            >
              Cancel
            </Button>
          </div>
        )}
        <FilePicker inputRef={picker} onFile={(f) => void take(f)} />
      </div>
      {error && (
        <p className="flex items-start gap-2 text-sm text-destructive" role="alert">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {error}
        </p>
      )}
    </div>
  );
}

function FilePicker({
  inputRef,
  onFile,
}: {
  inputRef: React.RefObject<HTMLInputElement | null>;
  onFile: (file: File) => void;
}) {
  return (
    <input
      ref={inputRef}
      type="file"
      className="sr-only"
      tabIndex={-1}
      accept={Object.keys(UPLOAD_TYPES).join(",")}
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) onFile(f);
      }}
    />
  );
}
