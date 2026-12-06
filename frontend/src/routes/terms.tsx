import { createFileRoute } from "@tanstack/react-router";
import { PageHero } from "@/components/site/Layout";
import { PRIVACY_NOTICE_VERSION } from "@/lib/api";
import { ContactDetails } from "@/components/site/ContactDetails";
import { LEGAL, companyName, isApproved, legalSubtitle, registrationLine } from "@/lib/legal";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service | Minds Digital Legacy" },
      {
        name: "description",
        content: "The rules for using a Minds Digital Legacy account, in plain language.",
      },
      { name: "robots", content: "index, follow" },
    ],
  }),
  component: () => (
    <>
      <PageHero
        eyebrow="Terms"
        title="Terms of Service"
        text={legalSubtitle(PRIVACY_NOTICE_VERSION, LEGAL.terms)}
      />
      <section className="container-mdl prose max-w-3xl space-y-6 py-16 text-muted-foreground">
        {!isApproved(LEGAL.terms) && (
          <p className="rounded-md border border-accent/40 bg-accent/10 p-4 text-sm text-foreground">
            These terms are a plain-language working draft. They have not yet been reviewed by a
            Rwandan lawyer. Do not rely on them as final.
          </p>
        )}
        <div>
          <h2 className="text-xl font-bold text-primary">Your account</h2>
          <ul className="mt-2 list-disc space-y-1 pl-6">
            <li>One person, one account. Keep your sign-in details to yourself.</li>
            <li>Give us true information, and keep your email address up to date.</li>
            <li>
              If you are under 16, a parent or guardian must confirm before your account can be
              used.
            </li>
            <li>
              You are responsible for what happens under your account. Tell us quickly if you think
              someone else has used it.
            </li>
          </ul>
        </div>
        <div>
          <h2 className="text-xl font-bold text-primary">Using MDL</h2>
          <ul className="mt-2 list-disc space-y-1 pl-6">
            <li>Be respectful to learners, mentors, staff and clients.</li>
            <li>
              Do not try to break into other accounts, overload our services, or use MDL to harm or
              deceive anyone.
            </li>
            <li>
              Do not upload anything you do not have the right to share, or anything unlawful.
            </li>
            <li>
              Client and programme information you see through MDL is confidential and may only be
              used for the work you are authorised to do.
            </li>
          </ul>
        </div>
        <div>
          <h2 className="text-xl font-bold text-primary">Your content and profile</h2>
          <p className="mt-2">
            You keep ownership of what you add to your profile. You choose who can see it from your
            account&apos;s privacy settings. You let MDL store and show it as you have chosen, so
            the service can work.
          </p>
        </div>
        <div>
          <h2 className="text-xl font-bold text-primary">Ending your account</h2>
          <p className="mt-2">
            You can deactivate or delete your account at any time from your account page. We may
            suspend an account that breaks these terms or puts others at risk, and we will say why
            where we can.
          </p>
        </div>
        <div>
          <h2 className="text-xl font-bold text-primary">Changes and contact</h2>
          <p className="mt-2">
            If these terms change in a way that matters, we will tell you before the change applies.
            Questions can go through the contact page.
          </p>
          <p className="mt-4">
            {companyName()}
            {registrationLine() ? `. ${registrationLine()}` : ""}
          </p>
          <ContactDetails className="mt-2" />
        </div>
      </section>
    </>
  ),
});
