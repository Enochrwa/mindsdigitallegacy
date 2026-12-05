import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ClipboardPaste,
  Clock,
  ListVideo,
  Loader2,
  Sparkles,
  TriangleAlert,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { failureMessage, formatDuration, moveItem, parseDuration } from "@/lib/admin";
import { draftFromVideo, isReady, resolveYoutube, splitLinks } from "@/lib/video";
import type { DraftLesson } from "@/lib/video";
import { inputCls } from "./ui";

export interface ImportSource {
  /** Playlist or first video title, offered as the course title. */
  title: string;
  channel: string;
}

let counter = 0;
const nextKey = (): string => `d${String((counter += 1))}`;

/**
 * Paste one or many YouTube links (videos or a whole playlist) and get an editable list of lessons.
 * Nothing is saved here: the parent decides what to do with the lessons (new course, or add to a course).
 */
export function LinkImporter({
  items,
  onItems,
  onSource,
}: {
  items: DraftLesson[];
  onItems: (items: DraftLesson[]) => void;
  onSource?: (source: ImportSource) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<string[]>([]);
  const [offer, setOffer] = useState<string | null>(null);

  const read = async (raw: string) => {
    const links = splitLinks(raw);
    if (links.length === 0) return;
    setBusy(true);
    setNotes([]);
    setOffer(null);
    const added: DraftLesson[] = [];
    const problems: string[] = [];
    const have = new Set(items.map((i) => (i.video ? i.video.videoId : "")));
    let source: ImportSource | null = null;
    for (const link of links) {
      const result = await resolveYoutube(link);
      if (!result.ok) {
        problems.push(
          `${link.length > 48 ? `${link.slice(0, 45)}…` : link}: ${failureMessage(result)}`,
        );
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
              ? `Only the first ${String(r.videos.length)} videos of the playlist could be read. Ask the technical owner to add a YouTube API key to import up to 100.`
              : "The playlist has more than 100 videos. The first 100 were read; add the rest later with “Add from YouTube”.",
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
      onItems([...items, ...added]);
      if (source && items.length === 0) onSource?.(source);
      setText("");
    }
    setNotes(problems);
    setBusy(false);
  };

  const patch = (key: string, change: Partial<DraftLesson>) =>
    onItems(items.map((i) => (i.key === key ? { ...i, ...change } : i)));

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-dashed border-border bg-muted/30 p-4">
        <label className="block text-sm font-medium" htmlFor="yt-links">
          <span className="flex items-center gap-2">
            <ClipboardPaste className="h-4 w-4 text-accent" aria-hidden />
            Paste YouTube links
          </span>
        </label>
        <textarea
          id="yt-links"
          className={`${inputCls} min-h-[5.5rem] font-mono`}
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
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <Button
            type="button"
            size="sm"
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
      </div>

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
        <ul
          className="space-y-1 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
          role="alert"
        >
          {notes.map((n) => (
            <li key={n} className="flex items-start gap-2">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {n}
            </li>
          ))}
        </ul>
      )}

      {items.length > 0 && (
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
            <p className="font-medium" aria-live="polite">
              {items.length} {items.length === 1 ? "lesson" : "lessons"} ·{" "}
              <span className="font-normal text-muted-foreground">
                {formatDuration(items.reduce((n, i) => n + (i.video?.durationSec ?? 0), 0))} of
                video
              </span>
            </p>
            <Button type="button" size="sm" variant="ghost" onClick={() => onItems([])}>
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
                onMove={(dir) => onItems(moveItem(items, index, dir))}
                onRemove={() => onItems(items.filter((i) => i.key !== d.key))}
              />
            ))}
          </ol>
        </div>
      )}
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
}: {
  d: DraftLesson;
  index: number;
  last: boolean;
  onPatch: (change: Partial<DraftLesson>) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  const [length, setLength] = useState(
    d.video && d.video.durationSec > 0 ? formatDuration(d.video.durationSec) : "",
  );
  const needsLength = d.video !== null && d.video.durationSec < 1;
  const blocked = d.problem?.startsWith("This video") === true;
  const ready = isReady(d);
  return (
    <li
      className={`flex gap-3 rounded-xl border bg-card p-2.5 shadow-sm ${
        blocked ? "border-destructive/40" : ready ? "border-border" : "border-amber-500/50"
      }`}
    >
      <div className="relative shrink-0">
        <img
          src={d.thumbnailUrl}
          alt=""
          width={128}
          height={72}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="h-[72px] w-32 rounded-md bg-muted object-cover"
        />
        <span className="absolute left-1 top-1 grid h-5 min-w-5 place-items-center rounded bg-black/70 px-1 text-[11px] font-semibold text-white">
          {index + 1}
        </span>
      </div>
      <div className="min-w-0 flex-1 space-y-1.5">
        <input
          aria-label={`Lesson ${String(index + 1)} title`}
          className={`${inputCls} mt-0 font-medium`}
          value={d.title}
          maxLength={120}
          onChange={(e) => onPatch({ title: e.target.value })}
        />
        <div className="flex flex-wrap items-center gap-2">
          {needsLength ? (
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
                  if (sec !== null && d.video)
                    onPatch({
                      video: { ...d.video, durationSec: sec },
                      problem: undefined,
                    });
                }}
              />
            </label>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
              <Clock className="h-3.5 w-3.5" aria-hidden />
              {formatDuration(d.video?.durationSec ?? 0)}
            </span>
          )}
          {d.channel && <span className="text-xs text-muted-foreground">· {d.channel}</span>}
          {d.problem && !(needsLength && !blocked) && (
            <span className={`text-xs ${blocked ? "text-destructive" : "text-amber-700"}`}>
              {d.problem}
            </span>
          )}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-center justify-between">
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={`Remove lesson ${String(index + 1)}`}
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
