import { createFileRoute } from "@tanstack/react-router";
import { Handshake } from "lucide-react";
import { PageHero, SectionTitle } from "@/components/site/Layout";
import { LeadForm } from "@/components/site/LeadForm";
import { contactBasics } from "@/components/site/leadFields";
import { MODELS, MODEL_LABEL, MODEL_TEXT, PROFILE_LABEL, PROFILE_TYPES } from "@/lib/partners";
import { usePublicPartners } from "@/lib/partners";

const TITLE = "Partner with us | Minds Digital Legacy";
const DESCRIPTION =
  "Universities, employers, agencies, experts and funders: the ways to work with Minds Digital Legacy, and how to start.";

export const Route = createFileRoute("/partners")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PartnersPage,
});

function PartnersPage() {
  const partners = usePublicPartners();
  const current = partners.data ?? [];
  return (
    <>
      <PageHero
        eyebrow="Partners"
        title="Work with us"
        text="We work with institutions, employers, experts and funders who want to build digital skills and systems in Rwanda. Tell us who you are and how you would like to work together."
      />

      <section aria-labelledby="ways" className="container-mdl py-16">
        <SectionTitle eyebrow="Ways to work together" title="Seven ways to partner" />
        <ul className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {MODELS.map((m) => (
            <li key={m} className="rounded-lg border border-border p-5">
              <p className="font-display font-semibold text-primary">{MODEL_LABEL[m]}</p>
              <p className="mt-2 text-sm text-muted-foreground">{MODEL_TEXT[m]}</p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="who" className="bg-muted py-16">
        <div className="container-mdl">
          <SectionTitle eyebrow="Who can partner" title="Organisations and people we work with" />
          <ul className="mt-8 flex flex-wrap gap-2">
            {PROFILE_TYPES.map((p) => (
              <li
                key={p}
                className="rounded-full border border-border bg-background px-4 py-1.5 text-sm"
              >
                {PROFILE_LABEL[p]}
              </li>
            ))}
          </ul>
          <div className="mt-8 flex max-w-3xl gap-3 rounded-lg border border-border bg-background p-5">
            <Handshake className="h-5 w-5 shrink-0 text-accent" aria-hidden />
            <p className="text-sm">
              <strong>Written agreement first.</strong> We do not start work together, and no money
              changes hands, until both sides have signed a written agreement. A first conversation
              commits nobody.
            </p>
          </div>
        </div>
      </section>

      {current.length > 0 ? (
        <section aria-labelledby="current" className="container-mdl py-16">
          <SectionTitle eyebrow="Working with us now" title="Our partners" />
          <ul className="mt-8 grid gap-4 md:grid-cols-2">
            {current.map((p) => (
              <li key={p.name} className="rounded-lg border border-border p-5">
                <p className="font-display font-semibold text-primary">{p.name}</p>
                <p className="text-xs text-muted-foreground">
                  {p.profile} · {p.models.join(", ")}
                </p>
                <p className="mt-2 text-sm">{p.blurb}</p>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-muted-foreground">
            Listed with each partner's written permission.
          </p>
        </section>
      ) : null}

      <section id="start" className="bg-muted py-16">
        <div className="container-mdl max-w-3xl">
          <SectionTitle eyebrow="Start the conversation" title="Tell us about your organisation" />
          <LeadForm
            form="partner"
            title="Partnership enquiry"
            submitLabel="Send enquiry"
            fields={[
              ...contactBasics,
              { name: "organization", label: "Organisation (or your own name)", required: true },
              {
                name: "profile",
                label: "Who you are",
                type: "select",
                options: PROFILE_TYPES.map((p) => PROFILE_LABEL[p]),
                required: true,
              },
              {
                name: "model",
                label: "How you would like to work together",
                type: "select",
                options: MODELS.map((m) => MODEL_LABEL[m]),
                required: true,
              },
              { name: "offer", label: "What you could bring", type: "textarea" },
              { name: "details", label: "Anything else we should know", type: "textarea" },
            ]}
          />
        </div>
      </section>
    </>
  );
}
