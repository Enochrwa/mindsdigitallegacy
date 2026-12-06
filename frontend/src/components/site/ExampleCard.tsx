import { EXAMPLE_LABEL } from "@/lib/content";

/** A portfolio card. Every card says it is an illustration (Sprint 7, G1); no client or result is named. */
export function ExampleCard({
  project,
}: {
  project: { title: string; sector: string; text: string };
}) {
  return (
    <article className="rounded-xl border border-border bg-card p-6 shadow-card">
      <span className="eyebrow">{project.sector}</span>
      <h2 className="mt-2 text-xl font-bold text-primary">{project.title}</h2>
      <p className="mt-2 text-muted-foreground">{project.text}</p>
      <p className="mt-4 text-xs font-semibold text-muted-foreground">{EXAMPLE_LABEL}</p>
    </article>
  );
}
