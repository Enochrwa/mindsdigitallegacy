import { Link } from "@tanstack/react-router";
import { CirclePlay, ClipboardCheck, FileText, ListChecks } from "lucide-react";
import { formatDuration } from "@/lib/academy";
import type { CourseDetail } from "@/lib/academy";

/** The course's lessons beside the one being watched, so moving on is one click. */
export function CourseOutline({
  slug,
  sections,
  currentSlug,
  percent,
}: {
  slug: string;
  sections: CourseDetail["sections"];
  currentSlug: string;
  percent?: number | undefined;
}) {
  let n = 0;
  return (
    <nav aria-label="Course lessons" className="rounded-2xl border border-border bg-card shadow-sm">
      {percent !== undefined && (
        <div className="border-b border-border p-4">
          <div className="flex items-baseline justify-between text-sm">
            <span className="font-semibold">Your progress</span>
            <span className="tabular-nums text-muted-foreground">{percent}%</span>
          </div>
          <div
            className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label="Your progress in this course"
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-accent transition-[width]"
              style={{ width: `${String(percent)}%` }}
            />
          </div>
        </div>
      )}
      <div className="max-h-[70vh] overflow-y-auto p-2">
        {sections.map((s) => (
          <div key={s.title} className="mb-2">
            <p className="px-2 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {s.title}
            </p>
            <ol>
              {s.lessons.map((l) => {
                n += 1;
                const current = l.slug === currentSlug;
                const Icon =
                  l.kind === "video"
                    ? CirclePlay
                    : l.kind === "quiz"
                      ? ListChecks
                      : l.kind === "assignment"
                        ? ClipboardCheck
                        : FileText;
                return (
                  <li key={l.slug}>
                    <Link
                      to="/courses/$slug/learn/$lessonSlug"
                      params={{ slug, lessonSlug: l.slug }}
                      aria-current={current ? "page" : undefined}
                      className={`flex items-start gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
                        current ? "bg-primary text-primary-foreground" : "hover:bg-muted"
                      }`}
                    >
                      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block leading-snug">
                          <span className="tabular-nums opacity-70">{n}. </span>
                          {l.title}
                        </span>
                        {l.durationSec ? (
                          <span
                            className={`text-xs ${current ? "opacity-80" : "text-muted-foreground"}`}
                          >
                            {formatDuration(l.durationSec)}
                          </span>
                        ) : null}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </div>
        ))}
      </div>
    </nav>
  );
}
