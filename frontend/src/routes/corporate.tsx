import { createFileRoute } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { PageHero, SectionTitle } from "@/components/site/Layout";
import { LeadForm } from "@/components/site/LeadForm";
import { contactBasics } from "@/components/site/leadFields";
import { StatusBadge } from "@/components/site/StatusBadge";
import { corporateOffers, courseCategories } from "@/lib/content";
export const Route = createFileRoute("/corporate")({
  head: () => ({
    meta: [
      { title: "Corporate & Institutional Training | Minds Digital Legacy" },
      {
        name: "description",
        content:
          "Tailored technology training and digital transformation programs for organizations and institutions.",
      },
      {
        property: "og:title",
        content: "Corporate & Institutional Training | Minds Digital Legacy",
      },
      {
        property: "og:description",
        content:
          "Tailored technology training and digital transformation programs for organizations and institutions.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <>
      <PageHero
        eyebrow="Corporate & institutional"
        title="Upskill your team, transform your organization"
        text="Tell us what your team needs and we will say what we can provide, at your premises, online or at MDL."
      />
      <section className="container-mdl grid gap-4 py-16 md:grid-cols-3">
        {corporateOffers.map((o) => (
          <div key={o.text} className="flex gap-3 rounded-lg border border-border p-5">
            <Check className="h-5 w-5 shrink-0 text-accent" />
            <span className="font-medium">
              {o.text}
              {o.availability === "soon" ? (
                <StatusBadge status="soon" className="ml-2 align-middle" />
              ) : (
                <span className="ml-2 align-middle text-xs font-normal text-muted-foreground">
                  On request
                </span>
              )}
            </span>
          </div>
        ))}
      </section>
      <section className="bg-muted py-16">
        <div className="container-mdl max-w-3xl">
          <SectionTitle eyebrow="Request" title="Request a corporate program" />
          <LeadForm
            form="corporate"
            title="Program request"
            submitLabel="Send request"
            fields={[
              ...contactBasics,
              { name: "organization", label: "Organization", required: true },
              {
                name: "sector",
                label: "Organization type",
                type: "select",
                options: [
                  "Business",
                  "School / University",
                  "Government",
                  "NGO",
                  "Healthcare",
                  "Other",
                ],
                required: true,
              },
              {
                name: "topic",
                label: "Training area",
                type: "select",
                options: courseCategories.map((c) => c.title),
                required: true,
              },
              { name: "participants", label: "Number of participants" },
              { name: "details", label: "Goals and details", type: "textarea" },
            ]}
          />
        </div>
      </section>
    </>
  ),
});
