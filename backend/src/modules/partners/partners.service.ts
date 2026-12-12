import { randomUUID } from "node:crypto";
import { AppError, notFound } from "../../core/errors.js";
import type { LeadAdminRepository } from "../leads/leads.admin.js";
import { agreementAllows, editProblems, noteNeedsAgreement, publicView } from "./partners.rules.js";
import type { PublicPartner } from "./partners.rules.js";
import type {
  CollaborationModel,
  NewPartner,
  Partner,
  PartnerEdit,
  PartnerListQuery,
  PartnerNote,
  PartnerNoteKind,
  PartnerRepository,
  ProfileType,
} from "./partners.types.js";

export interface PartnerDeps {
  partners: PartnerRepository;
  leads: LeadAdminRepository;
  now: () => Date;
}

export type PartnerService = ReturnType<typeof createPartnerService>;

export function createPartnerService({ partners, leads, now }: PartnerDeps) {
  async function mustFind(id: string): Promise<Partner> {
    const p = await partners.findById(id);
    if (p === null) throw notFound();
    return p;
  }
  /** A lead may be linked only if it is a partner inquiry; anything else is a mistake or an attempt to attach private data. */
  async function checkLead(leadId: string): Promise<void> {
    const lead = await leads.findById(leadId);
    if (lead === null || lead.kind !== "partner_inquiry")
      throw new AppError(400, "VALIDATION_ERROR", "Link a partner inquiry from the leads list.");
  }

  return {
    list: (q: PartnerListQuery) => partners.list(q),
    get: mustFind,

    async create(
      input: {
        name: string;
        profileType: ProfileType;
        models: CollaborationModel[];
        contactName?: string | undefined;
        contactEmail?: string | undefined;
        leadId?: string | undefined;
      },
      actorId: string,
    ): Promise<Partner> {
      if (input.leadId !== undefined) await checkLead(input.leadId);
      const data: NewPartner = {
        name: input.name,
        profileType: input.profileType,
        models: [...new Set(input.models)],
        contactName: input.contactName,
        contactEmail: input.contactEmail,
        leadIds: input.leadId === undefined ? [] : [input.leadId],
        createdBy: actorId,
      };
      return partners.create(data, now());
    },

    async update(
      id: string,
      version: number,
      edit: PartnerEdit,
      actorId: string,
    ): Promise<Partner> {
      const current = await mustFind(id);
      const next: PartnerEdit = { ...edit };
      if (edit.agreement !== undefined)
        next.agreement = { ...edit.agreement, updatedBy: actorId, updatedAt: now() };
      if (edit.models !== undefined) next.models = [...new Set(edit.models)];
      const problems = editProblems(current, next);
      if (problems.length > 0) throw new AppError(409, "NOT_ALLOWED", problems.join(" "));
      const updated = await partners.edit(id, version, next, now());
      if (updated === null)
        throw new AppError(409, "STALE_VERSION", "Someone else changed this partner. Reload it.");
      return updated;
    },

    async linkLead(id: string, leadId: string): Promise<Partner> {
      const current = await mustFind(id);
      await checkLead(leadId);
      if (current.leadIds.includes(leadId)) return current;
      const updated = await partners.edit(
        id,
        current.version,
        { leadIds: [...current.leadIds, leadId] },
        now(),
      );
      if (updated === null)
        throw new AppError(409, "STALE_VERSION", "Someone else changed this partner. Try again.");
      return updated;
    },

    /** Work and payment notes record commitments, so they are refused until the agreement is signed. */
    async addNote(id: string, kind: PartnerNoteKind, text: string, by: string): Promise<Partner> {
      const current = await mustFind(id);
      if (noteNeedsAgreement(kind) && !agreementAllows(current.agreement.status))
        throw new AppError(
          409,
          "AGREEMENT_REQUIRED",
          "Record work or payment only after a written agreement is signed. Use a plain note until then.",
        );
      const note: PartnerNote = { id: randomUUID(), kind, text, by, at: now() };
      const updated = await partners.addNote(id, note, now());
      if (updated === null) throw notFound();
      return updated;
    },

    async remove(id: string): Promise<void> {
      const p = await mustFind(id);
      if (p.status === "working")
        throw new AppError(
          409,
          "WORKING",
          "End or pause the partnership before deleting the record.",
        );
      if (!(await partners.remove(id))) throw notFound();
    },

    async publicList(): Promise<PublicPartner[]> {
      return (await partners.listPublic())
        .map(publicView)
        .filter((v): v is PublicPartner => v !== null);
    },
  };
}
