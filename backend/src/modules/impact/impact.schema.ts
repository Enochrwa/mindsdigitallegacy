import { z } from "zod";
import { ENTRY_KINDS } from "./impact.types.js";

const text = (min: number, max: number) => z.string().trim().min(min).max(max);

export const impactEntrySchema = z.strictObject({
  kind: z.enum(ENTRY_KINDS),
  amount: z.number().positive().max(1_000_000_000),
  description: text(10, 300),
  basis: text(10, 500),
  projectId: text(1, 40).optional(),
});

export const impactEntryQuery = z.strictObject({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
