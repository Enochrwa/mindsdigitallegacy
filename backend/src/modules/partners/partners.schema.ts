import { z } from "zod";
import {
  AGREEMENT_STATUSES,
  COLLABORATION_MODELS,
  PARTNER_NOTE_KINDS,
  PARTNER_STATUSES,
  PROFILE_TYPES,
} from "./partners.types.js";

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-31.");
const models = z.array(z.enum(COLLABORATION_MODELS)).min(1).max(7);

export const partnerCreateSchema = z.strictObject({
  name: text(2, 120),
  profileType: z.enum(PROFILE_TYPES),
  models,
  contactName: text(1, 120).optional(),
  contactEmail: z.email().max(200).optional(),
  leadId: text(1, 40).optional(),
});

export const partnerEditSchema = z.strictObject({
  version: z.number().int().min(1),
  name: text(2, 120).optional(),
  profileType: z.enum(PROFILE_TYPES).optional(),
  models: models.optional(),
  status: z.enum(PARTNER_STATUSES).optional(),
  contactName: text(1, 120).nullable().optional(),
  contactEmail: z.email().max(200).nullable().optional(),
  agreement: z
    .strictObject({
      status: z.enum(AGREEMENT_STATUSES),
      signedOn: day.optional(),
      signedByName: text(2, 120).optional(),
      reference: text(1, 200).optional(),
    })
    .optional(),
  publicBlurb: text(10, 400).nullable().optional(),
  listPublicly: z.boolean().optional(),
});

export const partnerNoteSchema = z.strictObject({
  kind: z.enum(PARTNER_NOTE_KINDS).default("note"),
  text: text(1, 1000),
});

export const partnerLinkLeadSchema = z.strictObject({ leadId: text(1, 40) });

export const partnerQuery = z.strictObject({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  status: z.enum(PARTNER_STATUSES).optional(),
  profileType: z.enum(PROFILE_TYPES).optional(),
  model: z.enum(COLLABORATION_MODELS).optional(),
  q: z.string().trim().max(100).optional(),
});
