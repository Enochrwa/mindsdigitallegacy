import { createFileRoute } from "@tanstack/react-router";
import { PageHero } from "@/components/site/Layout";
import { ExampleCard } from "@/components/site/ExampleCard";
import { portfolioCopy, projects } from "@/lib/content";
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
  component: () => (
    <>
      <PageHero
        eyebrow={portfolioCopy.eyebrow}
        title={portfolioCopy.title}
        text={portfolioCopy.text}
      />
      <section className="container-mdl grid gap-5 py-16 md:grid-cols-2 lg:grid-cols-3">
        {projects.map((p) => (
          <ExampleCard key={p.title} project={p} />
        ))}
      </section>
    </>
  ),
});
