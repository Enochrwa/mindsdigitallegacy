import { createFileRoute } from "@tanstack/react-router";
import { PageHero } from "@/components/site/Layout";
import { useLocale } from "@/lib/locale-context";
import { PRIVACY_NOTICE_VERSION } from "@/lib/api";
import { ContactDetails } from "@/components/site/ContactDetails";
import { CONTACT, MAILBOXES } from "@/lib/company";
import {
  COMPLIANCE,
  LEGAL,
  companyName,
  isApproved,
  legalSubtitle,
  registrationLine,
} from "@/lib/legal";

/** Kinyarwanda readers get a short plain summary. The legal text itself stays in English, which is the version that applies. */
function KinyarwandaSummary() {
  const { locale, t } = useLocale();
  if (locale !== "rw") return null;
  return (
    <div lang="rw" className="rounded-md border border-border bg-muted p-4 text-sm text-foreground">
      <p className="font-semibold">{t("privacy.summaryTitle")}</p>
      <p className="mt-1">{t("privacy.summary", { email: MAILBOXES.privacy })}</p>
    </div>
  );
}

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Notice | Minds Digital Legacy" },
      {
        name: "description",
        content: "How Minds Digital Legacy collects, uses, stores and protects your personal data.",
      },
      { name: "robots", content: "index, follow" },
    ],
  }),
  component: () => (
    <>
      <PageHero
        eyebrow="Privacy"
        title="Privacy notice"
        text={legalSubtitle(PRIVACY_NOTICE_VERSION, LEGAL.privacy)}
      />
      <section className="container-mdl prose max-w-3xl space-y-6 py-16 text-muted-foreground">
        <KinyarwandaSummary />
        {!isApproved(LEGAL.privacy) && (
          <p className="rounded-md border border-accent/40 bg-accent/10 p-4 text-sm text-foreground">
            This notice is a working draft written to match Rwanda&apos;s Law No. 058/2021 on the
            protection of personal data and privacy. It has not yet been reviewed by a Rwandan
            lawyer
            {COMPLIANCE.ncsaRegistered
              ? "."
              : ", and MDL has not yet completed its registration with the National Cyber Security Authority."}{" "}
            Do not rely on it as final.
          </p>
        )}
        <div>
          <h2 className="text-xl font-bold text-primary">Who we are</h2>
          <p className="mt-2">
            {companyName()}, {CONTACT.location}, decides why and how your data is used (the data
            controller). A named data protection officer will be published here before launch. For
            any question or request about your personal data, write to{" "}
            <a className="underline" href={`mailto:${MAILBOXES.privacy}`}>
              {MAILBOXES.privacy}
            </a>
            .
          </p>
        </div>
        <div>
          <h2 className="text-xl font-bold text-primary">What we collect and why</h2>
          <ul className="mt-2 list-disc space-y-1 pl-6">
            <li>Contact forms: your name, email, phone and message, to answer you.</li>
            <li>
              Course and internship interest: the above plus your age group and, if you are under
              16, a parent or guardian contact, so a guardian can give consent.
            </li>
            <li>
              Accounts: email, name, username, country, what you are here for, a salted hash of your
              password (never the password itself), and a record of the consents you gave.
            </li>
            <li>
              Profile details you choose to add: phone number, city, organization, biography,
              skills, interests, language, time zone and a profile photo. You decide who can see
              each one from your account&apos;s privacy settings; email and phone are private unless
              you say otherwise.
            </li>
            <li>
              Pilot invitations: during our first small group, the name and email address a team
              member typed so we could send you an invitation link. The link works once, and the
              record keeps only that it was used, not who used it, after you delete your account.
            </li>
            <li>
              Feedback you send from inside the product: your message, an optional rating, the page
              you were on and your account, so we can reply. Our team can read it. We delete it when
              you delete your account.
            </li>
            <li>
              If you ask us to build something for your organisation: the details you gave on the
              form (your sector, how you work today, a rough budget and when you would like to
              start) and your contact details, kept with the project together with proposals, signed
              agreements, the payment plan, notes, and your answer if we ask how the work went. Only
              the MDL team members who run client projects can see them.
            </li>
            <li>
              Group training: if your school or company invites you, your email address on the
              invitation, whether you joined, and your own choice about sharing. If you choose to
              share, the managers of your organisation can see your name, the courses you take, your
              quiz results and your certificates. If you choose not to, they only see that you
              joined, as part of a count. You can change this or leave the group at any time from
              your account.
            </li>
            <li>
              Case studies: if a client agrees to be featured, we record who agreed, when and how,
              and publish only what they agreed to. If they take their consent back, it comes down
              at once.
            </li>
            <li>
              Sign-in and device records: the devices signed in to your account (browser and
              operating system, a shortened network address, an approximate country when available
              and last activity), shown to you so you can sign out any you do not recognise.
            </li>
            <li>
              Spam and bot protection: on sign-up, sign-in, password and contact forms we use
              Cloudflare Turnstile. Cloudflare receives technical details of your browser and
              network address to decide whether you are a person.
            </li>
            <li>
              Partners: if you or your organisation work with us, we keep a contact name and email,
              the written agreement details and our notes, to run the partnership. Only a name and a
              short description are ever shown publicly, and only with the partner&apos;s written
              permission. You can ask us to delete the record.
            </li>
            <li>
              Language choice: if you switch the site to Kinyarwanda, your browser remembers the
              choice on your own device. It is not sent to us.
            </li>
            <li>
              Security records: a shortened network address and the time of sign-ins and account
              changes, to detect abuse.
            </li>
          </ul>
        </div>
        <div>
          <h2 className="text-xl font-bold text-primary">Your consent</h2>
          <p className="mt-2">
            We ask for your consent to process your details for the purpose you submitted them.
            Marketing messages need a separate, optional consent, which is off by default. You can
            withdraw consent at any time.
          </p>
        </div>
        <div>
          <h2 className="text-xl font-bold text-primary">Children</h2>
          <p className="mt-2">
            If you are under 16, an account stays inactive until a parent or guardian confirms by
            email.
          </p>
        </div>
        <div>
          <h2 className="text-xl font-bold text-primary">How long we keep it</h2>
          <p className="mt-2">
            Contact and interest records are deleted automatically after 24 months (period to be
            confirmed with counsel). Account data is kept while your account exists and removed
            after you delete it. Group training memberships, including your sharing choice, are
            deleted with your account. Client project records are kept while we work together and
            for the period accounting and the law require afterwards (period to be confirmed with
            counsel). If you are a client and want your records deleted sooner, write to the privacy
            address below and we will erase what the law allows.
          </p>
        </div>
        <div>
          <h2 className="text-xl font-bold text-primary">Where it is stored and who sees it</h2>
          <p className="mt-2">
            The storage location is a pending decision; personal data must be stored in Rwanda
            unless the law allows otherwise. We do not sell your data. Only MDL staff who need it
            can see it.
          </p>
        </div>
        <div>
          <h2 className="text-xl font-bold text-primary">Your rights</h2>
          <p className="mt-2">
            You can ask to see, correct, export or delete your data, and to object to its use.
            Signed-in users can export or delete their account themselves. Others can write to{" "}
            <a className="underline" href={`mailto:${MAILBOXES.privacy}`}>
              {MAILBOXES.privacy}
            </a>
            .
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
