import { z } from "zod";
import {
  CLOSED_REASONS,
  DOCUMENT_KINDS,
  DOCUMENT_STATUSES,
  MILESTONE_STATUSES,
  NOTE_KINDS,
  PROJECT_STATUSES,
  STAGES,
} from "./projects.types.js";

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const rwf = z.number().int().min(0).max(10_000_000_000);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-31.");
const idLike = z.string().trim().min(1).max(40);

const milestone = z.strictObject({
  id: text(1, 64),
  title: text(1, 80),
  amountRwf: rwf,
  dueOn: day.optional(),
  status: z.enum(MILESTONE_STATUSES),
});

/**
 * A staff edit of the project record. `version` is the one the form loaded: it is how a stale form is noticed.
 * Anything left out is left as it was; `estimate` and `pricing` replace what is stored, so leaving a figure out
 * clears it.
 */
export const projectEditSchema = z.strictObject({
  version: z.number().int().min(1),
  title: text(3, 120).optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
  scope: z
    .strictObject({
      included: z.array(text(1, 200)).max(30),
      excluded: z.array(text(1, 200)).max(30),
    })
    .optional(),
  estimate: z
    .strictObject({
      hours: z.number().min(0).max(100_000).optional(),
      internalCostRwf: rwf.optional(),
    })
    .optional(),
  pricing: z.strictObject({ quotedPriceRwf: rwf.optional() }).optional(),
  ownerId: idLike.nullable().optional(),
  memberIds: z.array(idLike).max(10).optional(),
  internPlacementIds: z.array(idLike).max(20).optional(),
  organisationId: idLike.nullable().optional(),
  milestones: z.array(milestone).max(12).optional(),
});

export const projectQuery = z.strictObject({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  stage: z.enum(STAGES).optional(),
  status: z.enum(PROJECT_STATUSES).optional(),
  clientId: idLike.optional(),
  ownerId: idLike.optional(),
  q: z.string().trim().max(100).optional(),
});

export const stageSchema = z.strictObject({
  to: z.enum(STAGES),
  closedReason: z.enum(CLOSED_REASONS).optional(),
  reason: text(1, 300).optional(),
});

export const noteSchema = z.strictObject({
  kind: z.enum(NOTE_KINDS).default("note"),
  text: text(1, 2000),
});

export const documentUploadQuery = z.strictObject({
  kind: z.enum(DOCUMENT_KINDS),
  name: text(1, 200),
});

export const documentStatusSchema = z.strictObject({
  status: z.enum(DOCUMENT_STATUSES),
  signedByName: text(2, 120).optional(),
  signedOn: day.optional(),
});

/** What a client sends through the one-time link. */
export const reviewSchema = z.strictObject({
  rating: z.number().int().min(1).max(5),
  comment: text(1, 1000).optional(),
  wouldRecommend: z.boolean().optional(),
});

export const reviewTokenParam = z.string().regex(/^[A-Za-z0-9_-]{20,64}$/);
