import type {
  AgreementStatus,
  Partner,
  PartnerEdit,
  PartnerNoteKind,
  PartnerStatus,
} from "./partners.types.js";
import { MODEL_LABELS, PROFILE_LABELS } from "./partners.types.js";

/** Statuses that mean "we are doing something together". All of them need a signed agreement. */
const ACTIVE: ReadonlySet<PartnerStatus> = new Set(["working"]);

export const requiresSignedAgreement = (status: PartnerStatus): boolean => ACTIVE.has(status);

export const noteNeedsAgreement = (kind: PartnerNoteKind): boolean =>
  kind === "work" || kind === "payment";

/**
 * What stands in the way of this partner record after an edit. Empty means the edit may be stored.
 * One place for the gate, so the API, the tests and the screens cannot disagree.
 */
export function editProblems(current: Partner, edit: PartnerEdit): string[] {
  const out: string[] = [];
  const status = edit.status ?? current.status;
  const agreement = edit.agreement ?? current.agreement;
  if (requiresSignedAgreement(status) && agreement.status !== "signed")
    out.push("A partner cannot be marked as working until a written agreement is signed.");
  if (agreement.status === "signed") {
    if (!agreement.signedOn) out.push("Enter the date on the signed agreement.");
    if (!agreement.signedByName?.trim()) out.push("Enter who signed for the partner.");
  } else if (agreement.signedOn !== undefined || agreement.signedByName !== undefined) {
    out.push("Signing details belong only to a signed agreement.");
  }
  const listing = edit.listPublicly ?? current.listPublicly;
  const blurb =
    edit.publicBlurb === undefined ? current.publicBlurb : (edit.publicBlurb ?? undefined);
  if (listing && !blurb?.trim())
    out.push("Write the short public description before listing a partner.");
  return out;
}

export const agreementAllows = (status: AgreementStatus): boolean => status === "signed";

export const isPubliclyListed = (p: Partner): boolean =>
  p.listPublicly &&
  p.status === "working" &&
  p.agreement.status === "signed" &&
  p.publicBlurb !== undefined &&
  p.publicBlurb.trim() !== "";

export interface PublicPartner {
  name: string;
  profile: string;
  models: string[];
  blurb: string;
}

/**
 * The only shape that leaves the building: an allow-list. No contact data, notes, agreement dates or ids,
 * so a field added to the record later cannot leak by accident.
 */
export function publicView(p: Partner): PublicPartner | null {
  if (!isPubliclyListed(p) || p.publicBlurb === undefined) return null;
  return {
    name: p.name,
    profile: PROFILE_LABELS[p.profileType],
    models: p.models.map((m) => MODEL_LABELS[m]),
    blurb: p.publicBlurb,
  };
}
