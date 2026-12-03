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
import type { PublicPosting } from "@/lib/internships";

export function PostingCard({ posting: p }: { posting: PublicPosting }) {
  const soon = opensLater(p);
  return (
    <article className="relative flex flex-col rounded-xl border border-border bg-card p-6 shadow-card transition duration-200 focus-within:ring-2 focus-within:ring-ring hover:border-accent motion-safe:hover:-translate-y-1">
      <div className="flex items-start justify-between gap-3">
        <p className="eyebrow">{DEPARTMENT_LABEL[p.department]}</p>
        <span
          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
            soon
              ? "border-border bg-muted text-muted-foreground"
              : "border-accent bg-accent/10 text-primary"
          }`}
        >
          {soon ? "Opening soon" : "Open now"}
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
      <p className="mt-auto border-t border-border pt-4 text-xs font-medium text-muted-foreground">
        {soon ? `Applications open ${dateText(p.opensAt)}` : deadlineText(p.closesAt)}
      </p>
    </article>
  );
}
