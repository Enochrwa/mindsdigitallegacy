import { useEffect, useState } from "react";
import { CheckCircle2, Ticket } from "lucide-react";
import { Field } from "@/components/auth/AuthShell";
import { inputClass } from "@/components/auth/helpers";
import { LeadForm } from "@/components/site/LeadForm";
import { contactBasics } from "@/components/site/leadFields";
import { normaliseInvite, pilotApi } from "@/lib/pilot";

/**
 * Shown only while sign-up is by invitation. The person types or arrives with a code; a quiet check says
 * "accepted" or nothing useful (a wrong code never explains itself). Anyone without a code can join the
 * waiting list, which is the ordinary course-interest form.
 */
export function InviteField({
  value,
  onChange,
  full,
}: {
  value: string;
  onChange: (code: string) => void;
  full: boolean;
}) {
  const [accepted, setAccepted] = useState<boolean | null>(null);
  const clean = normaliseInvite(value);

  useEffect(() => {
    setAccepted(null);
    if (clean === undefined) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void pilotApi.check(clean).then((r) => {
        if (!cancelled) setAccepted(r.ok ? r.data.valid : null);
      });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [clean]);

  return (
    <section
      aria-labelledby="pilot-title"
      className="rounded-xl border border-accent/40 bg-accent/10 p-4"
    >
      <h2 id="pilot-title" className="flex items-center gap-2 font-display text-base font-semibold">
        <Ticket className="h-4 w-4 text-gold-text" aria-hidden />
        We are starting with a small group
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {full
          ? "Every place in the first group is taken. Join the waiting list and we will write to you when more open."
          : "Sign-up is by invitation for now. Enter the code from your invitation email or message. No invitation? The waiting list is just below the form."}
      </p>
      {!full && (
        <Field label="Invitation code" error={undefined}>
          <input
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={20}
            value={value}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            aria-describedby="invite-state"
            className={`${inputClass} font-mono uppercase tracking-widest`}
          />
          <span id="invite-state" className="mt-1 block min-h-5 text-xs" aria-live="polite">
            {accepted === true && (
              <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Invitation accepted
              </span>
            )}
          </span>
        </Field>
      )}
    </section>
  );
}

/** The waiting list: the ordinary course-interest form. Outside the sign-up form (forms cannot nest). */
export function PilotWaitlist({ open }: { open: boolean }) {
  return (
    <details className="mt-4 text-sm" open={open}>
      <summary className="cursor-pointer font-medium text-primary">
        I do not have an invitation
      </summary>
      <div className="mt-3">
        <LeadForm
          form="academy"
          title="Join the waiting list"
          submitLabel="Join the waiting list"
          fields={[
            ...contactBasics.filter((f) => f.name === "fullName" || f.name === "email"),
            {
              name: "course",
              label: "I am joining",
              type: "select",
              options: ["Minds Digital Legacy pilot waiting list"],
              required: true,
            },
          ]}
        />
      </div>
    </details>
  );
}
