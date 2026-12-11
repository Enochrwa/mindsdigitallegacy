import { createFileRoute } from "@tanstack/react-router";
import { PageHero } from "@/components/site/Layout";
import { ExampleCard } from "@/components/site/ExampleCard";
import { caseStudyCopy, portfolioCopy, projects } from "@/lib/content";
import { useCaseStudies } from "@/lib/delivery";
import type { PublicCaseStudy } from "@/lib/delivery";

export const Route = createFileRoute("/portfolio")({
  head: () => ({
    meta: [
      { title: portfolioCopy.metaTitle },
      { name: "description", content: portfolioCopy.description },
      { property: "og:title", content: portfolioCopy.metaTitle },
      { property: "og:description", content: portfolioCopy.description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PortfolioPage,
});

function CaseStudyCard({ cs }: { cs: PublicCaseStudy }) {
  return (
    <article className="rounded-xl border border-border bg-card p-6 shadow-card">
      <span className="eyebrow">{cs.sector}</span>
      <h3 className="mt-2 text-xl font-bold text-primary">{cs.title}</h3>
      {cs.clientName ? <p className="mt-1 text-sm font-medium">{cs.clientName}</p> : null}
      <p className="mt-2 text-muted-foreground">{cs.summary}</p>
      {cs.challenge ? (
        <p className="mt-3 text-sm">
          <strong>Challenge. </strong>
          {cs.challenge}
        </p>
      ) : null}
      {cs.approach ? (
        <p className="mt-2 text-sm">
          <strong>What we did. </strong>
          {cs.approach}
        </p>
      ) : null}
      <p className="mt-2 text-sm">
        <strong>Result. </strong>
        {cs.result}
      </p>
      {/* The address comes from staff, is https only (checked on save and by the API), and opens without a referrer. */}
      <a
        href={cs.evidenceUrl}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="mt-4 inline-block text-sm font-semibold text-primary hover:underline"
      >
        {caseStudyCopy.evidenceLabel}
        <span className="sr-only"> for {cs.title} (opens in a new tab)</span>
      </a>
    </article>
  );
}

function PortfolioPage() {
  const studies = useCaseStudies();
  const items = studies.data ?? [];
  return (
    <>
      <PageHero
        eyebrow={portfolioCopy.eyebrow}
        title={portfolioCopy.title}
        text={portfolioCopy.text}
      />
      <section aria-labelledby="case-studies" className="container-mdl py-16">
        <h2 id="case-studies" className="text-2xl font-bold text-primary">
          {caseStudyCopy.title}
        </h2>
        {studies.isPending ? (
          <p className="mt-4 text-sm text-muted-foreground" role="status">
            Loading…
          </p>
        ) : items.length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-border p-6 text-muted-foreground">
            {caseStudyCopy.empty}
          </p>
        ) : (
          <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {items.map((cs) => (
              <CaseStudyCard key={cs.slug} cs={cs} />
            ))}
          </div>
        )}
      </section>
      <section aria-labelledby="examples" className="container-mdl pb-16">
        <h2 id="examples" className="text-2xl font-bold text-primary">
          {caseStudyCopy.examplesTitle}
        </h2>
        <div className="mt-6 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <ExampleCard key={p.title} project={p} />
          ))}
        </div>
      </section>
    </>
  );
}
