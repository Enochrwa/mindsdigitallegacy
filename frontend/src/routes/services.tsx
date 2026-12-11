import { createFileRoute } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { PageHero, SectionTitle } from "@/components/site/Layout";
import { LeadForm } from "@/components/site/LeadForm";
import { contactBasics } from "@/components/site/leadFields";
import { StatusBadge } from "@/components/site/StatusBadge";
import { SPECIALIST_NOTE, services } from "@/lib/content";
import { BUDGET_BANDS, SECTOR_OPTIONS, TIMELINES } from "@/lib/leads";
export const Route = createFileRoute("/services")({
  head: () => ({
    meta: [
      { title: "Technology Services | Minds Digital Legacy" },
      {
        name: "description",
        content:
          "Software, websites, mobile apps, IT support, data, digital marketing and cybersecurity awareness training from MDL. See what is open and what is coming soon.",
      },
      { property: "og:title", content: "Technology Services | Minds Digital Legacy" },
      {
        property: "og:description",
        content:
          "Software, websites, mobile apps, IT support, data, digital marketing and cybersecurity awareness training from MDL. See what is open and what is coming soon.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <>
      <PageHero
        eyebrow="Technology services"
        title="Digital solutions for real-world work"
        text="Tell us what you need. Each service below shows whether it is open or coming soon, and a request does not commit either side."
      />
      <section className="container-mdl grid gap-5 py-16 md:grid-cols-2 lg:grid-cols-3">
        {services.map((s) => (
          <div key={s.title} className="rounded-xl border border-border bg-card p-6 shadow-card">
            <div className="flex items-start justify-between gap-3">
              <s.icon className="h-8 w-8 text-accent" />
              <StatusBadge status={s.status} />
            </div>
            <h2 className="mt-4 text-xl font-bold text-primary">{s.title}</h2>
            <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
              {s.items.map((i) => (
                <li key={i} className="flex gap-2">
                  <Check className="h-4 w-4 shrink-0 text-accent" />
                  {i}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
      <p className="container-mdl -mt-8 pb-12 text-sm text-muted-foreground">{SPECIALIST_NOTE}</p>
      <section id="request" className="bg-muted py-16">
        <div className="container-mdl max-w-3xl">
          <SectionTitle eyebrow="Get started" title="Request a service" />
          <LeadForm
            form="services"
            title="Service request"
            submitLabel="Send request"
            fields={[
              ...contactBasics,
              { name: "organization", label: "Organization" },
              {
                name: "service",
                label: "Service needed",
                type: "select",
                options: services.map((s) => s.title),
                required: true,
              },
              {
                name: "sector",
                label: "Your sector",
                type: "select",
                options: SECTOR_OPTIONS,
                required: true,
              },
              {
                name: "currentProcess",
                label: "How do you do this today?",
                type: "textarea",
                full: true,
              },
              {
                name: "budgetBand",
                label: "Rough budget",
                type: "select",
                options: BUDGET_BANDS.map(([, label]) => label),
                required: true,
              },
              {
                name: "timeline",
                label: "When would you like to start?",
                type: "select",
                options: TIMELINES.map(([, label]) => label),
                required: true,
              },
              { name: "details", label: "Project details", type: "textarea", required: true },
            ]}
          />
        </div>
      </section>
    </>
  ),
});
