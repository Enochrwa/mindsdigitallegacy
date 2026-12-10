/**
 * How the public can reach MDL, and who may be named on the site (Sprint 7, G4 and G5).
 *
 * Each field is optional and is shown only when it is set. Nothing here is ever invented: until the founders
 * give the real values (F12 for contact details, F13 for people) the site shows the location and nothing more.
 * The contact page, the footer, the legal pages and the support page all read this one constant.
 */
export interface ContactDetails {
  location: string;
  address?: string;
  email?: string;
  phone?: string;
  hours?: string;
}

/** The official domain (registered 2026-12-10) and its mailboxes. Inbound mail is routed by Cloudflare (docs/12 s15). */
export const DOMAIN = "mindsdigitallegacy.co.rw";

export const MAILBOXES = {
  /** General enquiries: shown on the contact page and in the footer. */
  info: `info@${DOMAIN}`,
  /** Learners and account help; also the Reply-To on every email the API sends. */
  support: `support@${DOMAIN}`,
  /** Requests about personal data (Law No. 058/2021): access, correction, deletion. */
  privacy: `privacy@${DOMAIN}`,
  /** Vulnerability reports (SECURITY.md, /.well-known/security.txt). */
  security: `security@${DOMAIN}`,
} as const;

export const CONTACT: ContactDetails = {
  location: "Kigali, Rwanda",
  email: MAILBOXES.info,
};

export type ContactKey = keyof ContactDetails;

const CONTACT_LABEL: Record<ContactKey, string> = {
  location: "Location",
  address: "Address",
  email: "Email",
  phone: "Telephone",
  hours: "Hours",
};

/** The fields that are really set, in display order. Blank or whitespace-only values are treated as unset. */
export function contactEntries(
  contact: ContactDetails = CONTACT,
): { key: ContactKey; label: string; value: string }[] {
  const order: ContactKey[] = ["location", "address", "email", "phone", "hours"];
  return order.flatMap((key) => {
    const value = contact[key]?.trim();
    return value ? [{ key, label: CONTACT_LABEL[key], value }] : [];
  });
}

/** One line for the footer: location plus any email or telephone that is set. Never a placeholder. */
export function footerContact(contact: ContactDetails = CONTACT): string {
  return contactEntries(contact)
    .filter((e) => e.key === "location" || e.key === "email" || e.key === "phone")
    .map((e) => e.value)
    .join(" · ");
}

/** A person or partner MDL may name publicly. */
export interface TeamMember {
  name: string;
  role: string;
  /** The founders have confirmed this person is part of MDL. */
  confirmed: boolean;
  /** The person's permission to be named is on record (F13). */
  permissionRecorded: boolean;
}

/** Empty on purpose: nobody is shown until each entry is confirmed and has permission recorded. */
export const TEAM: TeamMember[] = [];

/** Only verified people, with permission, are ever rendered. */
export function visibleTeam(list: readonly TeamMember[] = TEAM): TeamMember[] {
  return list.filter((m) => m.confirmed && m.permissionRecorded && m.name.trim() !== "");
}
