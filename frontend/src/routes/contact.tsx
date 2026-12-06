import { createFileRoute } from "@tanstack/react-router";
import { PageHero } from "@/components/site/Layout";
import { LeadForm } from "@/components/site/LeadForm";
import { contactBasics } from "@/components/site/leadFields";
import { ContactDetails } from "@/components/site/ContactDetails";
export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact Us | Minds Digital Legacy" },
      {
        name: "description",
        content:
          "Get in touch with Minds Digital Legacy for services, training, internships or partnerships.",
      },
      { property: "og:title", content: "Contact Us | Minds Digital Legacy" },
      {
        property: "og:description",
        content:
          "Get in touch with Minds Digital Legacy for services, training, internships or partnerships.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <>
      <PageHero
        eyebrow="Contact"
        title="Let's talk"
        text="Questions about services, courses, internships or partnerships? Send us a message."
      />
      <section className="container-mdl grid gap-10 py-16 lg:grid-cols-3">
        <div>
          <ContactDetails />
        </div>
        <div className="lg:col-span-2">
          <LeadForm
            form="contact"
            title="Send a message"
            submitLabel="Send message"
            fields={[
              ...contactBasics,
              {
                name: "subject",
                label: "Subject",
                type: "select",
                options: [
                  "Services",
                  "Academy",
                  "Internships",
                  "Corporate training",
                  "Partnership",
                  "Other",
                ],
                required: true,
              },
              { name: "message", label: "Message", type: "textarea", required: true },
            ]}
          />
        </div>
      </section>
    </>
  ),
});
