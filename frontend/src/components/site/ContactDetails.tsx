import { CONTACT, contactEntries } from "@/lib/company";
import type { ContactDetails as Details } from "@/lib/company";

/** Renders only the contact fields that are set (Sprint 7, G4). Never shows a placeholder for a missing one. */
export function ContactDetails({
  contact = CONTACT,
  className = "",
}: {
  contact?: Details;
  className?: string;
}) {
  const entries = contactEntries(contact);
  return (
    <dl className={className}>
      {entries.map((e) => (
        <div key={e.key} className="mb-3">
          <dt className="font-bold text-primary">{e.label}</dt>
          <dd className="text-muted-foreground">
            {e.key === "email" ? (
              <a className="underline" href={`mailto:${e.value}`}>
                {e.value}
              </a>
            ) : e.key === "phone" ? (
              <a className="underline" href={`tel:${e.value.replace(/[^+0-9]/g, "")}`}>
                {e.value}
              </a>
            ) : (
              e.value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
