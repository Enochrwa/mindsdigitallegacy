import { Link } from "@tanstack/react-router";
import { Clock, MapPin, Users } from "lucide-react";
import {
  COMPENSATION_LABEL,
  DEPARTMENT_LABEL,
  MODE_LABEL,
  dateText,
  deadlineText,
  opensLater,
  workload,
} from "@/lib/internships";
import type { PostingView } from "@/lib/internships";
import { SaveButton } from "./SaveButton";

export function PostingCard({
  posting: p,
  closed = false,
}: {
  posting: PostingView;
  closed?: boolean;
}) {
  const soon = opensLater(p);
  const status = closed ? "Closed" : soon ? "Opening soon" : "Open now";
  return (
    <article className="relative flex flex-col rounded-xl border border-border bg-card p-6 shadow-card transition duration-200 focus-within:ring-2 focus-within:ring-ring hover:border-accent motion-safe:hover:-translate-y-1">
      <div className="flex items-start justify-between gap-3">
        <p className="eyebrow">{DEPARTMENT_LABEL[p.department]}</p>
        <span
          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
            soon || closed
              ? "border-border bg-muted text-muted-foreground"
              : "border-accent bg-accent/10 text-primary"
          }`}
        >
          {status}
        </span>
      </div>
      <h3 className="mt-2 text-xl font-bold text-primary">
        <Link
          to="/internships/$slug"
          params={{ slug: p.slug }}
          // The whole card is the link target, while screen readers still hear just the title.
          className="after:absolute after:inset-0 hover:underline focus-visible:underline"
        >
          {p.title}
        </Link>
      </h3>
      <p className="mt-2 text-sm text-muted-foreground">{p.summary}</p>
      <ul className="mb-4 mt-4 space-y-1.5 text-sm">
        <li className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-accent" aria-hidden />
          {MODE_LABEL[p.mode]} · {p.location}
        </li>
        <li className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-accent" aria-hidden />
          {workload(p)}
        </li>
        <li className="flex items-center gap-2">
          <Users className="h-4 w-4 text-accent" aria-hidden />
          {String(p.slots)} {p.slots === 1 ? "place" : "places"} ·{" "}
          {COMPENSATION_LABEL[p.compensation]}
        </li>
      </ul>
      {p.skills.length > 0 && (
        <ul className="mb-4 flex flex-wrap gap-1.5" aria-label="Skills">
          {p.skills.slice(0, 5).map((s) => (
            <li key={s} className="rounded-full bg-muted px-2.5 py-0.5 text-xs">
              {s}
            </li>
          ))}
        </ul>
      )}
      {p.match && p.skills.length > 0 && (
        <p className="mb-3 text-xs font-semibold text-primary">
          Your skills match: {String(p.match.percent)}%
        </p>
      )}
      <div className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-4">
        <p className="text-xs font-medium text-muted-foreground">
          {closed
            ? "No longer accepting applications"
            : soon
              ? `Applications open ${dateText(p.opensAt)}`
              : deadlineText(p.closesAt)}
        </p>
        <SaveButton slug={p.slug} title={p.title} saved={p.saved} />
      </div>
    </article>
  );
}
