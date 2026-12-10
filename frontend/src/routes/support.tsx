import { createFileRoute, Link } from "@tanstack/react-router";
import { Clock, LifeBuoy, MessageSquareText } from "lucide-react";
import { PageHero } from "@/components/site/Layout";
import { SUPPORT } from "@/lib/support";
import { ContactDetails } from "@/components/site/ContactDetails";
import { CONTACT, MAILBOXES } from "@/lib/company";

export const Route = createFileRoute("/support")({
  head: () => ({
    meta: [
      { title: "Help and support | Minds Digital Legacy" },
      {
        name: "description",
        content: "Answers to common questions and how to reach the Minds Digital Legacy team.",
      },
    ],
  }),
  component: SupportPage,
});

const ANSWERS: { q: string; a: React.ReactNode }[] = [
  {
    q: "I did not get my verification email",
    a: (
      <>
        Look in your spam or junk folder first. Then{" "}
        <Link to="/resend-verification" className="font-medium text-primary underline">
          ask for a new link
        </Link>
        . Each new link replaces the old one.
      </>
    ),
  },
  {
    q: "I forgot my password",
    a: (
      <>
        Use{" "}
        <Link to="/forgot-password" className="font-medium text-primary underline">
          the reset page
        </Link>
        . We will email a link that works once and for a short time.
      </>
    ),
  },
  {
    q: "My invitation link does not work",
    a: "Each invitation works for one person, one time, and can expire. If it says it is not valid, write to us from the contact page with the name it was made for, and we will send a new one.",
  },
  {
    q: "A course is locked",
    a: "Some courses unlock when friends you invite join and confirm their email. Your progress is shown on the Learning page. A friend only counts after they verify their email.",
  },
  {
    q: "A video will not play",
    a: "Check your connection, then reload the page. If it still fails, send us feedback from the button at the corner of the page (when you are signed in) and tell us which lesson it was.",
  },
  {
    q: "I want a copy of my data, or I want my account deleted",
    a: "Both are in My account, under Your data. Deleting is permanent after a short waiting period, and your feedback messages are deleted with it.",
  },
];

function SupportPage() {
  return (
    <>
      <PageHero
        eyebrow="Help"
        title="How can we help?"
        text="Quick answers first. If they do not solve it, a real person will read your message."
      />
      <section className="container-mdl grid max-w-5xl gap-10 py-14 lg:grid-cols-[1fr_20rem]">
        <div>
          <h2 className="text-xl font-bold text-primary">Common questions</h2>
          <div className="mt-4 divide-y divide-border rounded-xl border border-border bg-card">
            {ANSWERS.map((item) => (
              <details key={item.q} className="group p-4">
                <summary className="cursor-pointer list-none font-medium marker:hidden">
                  <span className="mr-2 inline-block transition-transform group-open:rotate-90">
                    ›
                  </span>
                  {item.q}
                </summary>
                <p className="mt-2 pl-5 text-sm text-muted-foreground">{item.a}</p>
              </details>
            ))}
          </div>
        </div>

        <aside className="space-y-4">
          <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
            <MessageSquareText className="h-6 w-6 text-accent" aria-hidden />
            <h2 className="mt-2 text-lg font-bold text-primary">Write to us</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Use the contact form and choose the subject that fits. Do not send passwords or codes
              in a message; we will never ask for them.
            </p>
            <Link
              to="/contact"
              className="mt-3 inline-block font-semibold text-primary underline decoration-accent underline-offset-4"
            >
              Open the contact form
            </Link>
          </div>
          <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
            <Clock className="h-6 w-6 text-accent" aria-hidden />
            <h2 className="mt-2 text-lg font-bold text-primary">When you will hear back</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              We aim to reply within {SUPPORT.firstReplyWorkingDays} working days. We answer{" "}
              {SUPPORT.hours}.
            </p>
          </div>
          <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
            <h2 className="mb-2 text-lg font-bold text-primary">Where we are</h2>
            <ContactDetails contact={{ ...CONTACT, email: MAILBOXES.support }} />
          </div>
          <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
            <LifeBuoy className="h-6 w-6 text-accent" aria-hidden />
            <h2 className="mt-2 text-lg font-bold text-primary">Is it us?</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Check the{" "}
              <Link to="/status" className="font-medium text-primary underline">
                status page
              </Link>{" "}
              to see whether something is down.
            </p>
          </div>
        </aside>
      </section>
    </>
  );
}
