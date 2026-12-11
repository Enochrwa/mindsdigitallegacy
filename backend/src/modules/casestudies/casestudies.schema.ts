import { z } from "zod";
import { CASE_STUDY_STATUSES, CONSENT_METHODS } from "./casestudies.types.js";

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const httpsUrl = z
  .string()
  .trim()
  .max(300)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === "https:" && u.username === "" && u.password === "";
    } catch {
      return false;
    }
  }, "Use a full https:// address.");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-31.");

export const caseStudyCreateSchema = z.strictObject({
  title: text(5, 100),
  sector: text(2, 60),
  summary: text(10, 300),
  challenge: text(1, 1500).optional(),
  approach: text(1, 1500).optional(),
  result: text(1, 1000).optional(),
  evidenceUrl: httpsUrl.optional(),
  clientName: text(1, 120).optional(),
  projectId: text(1, 40).optional(),
});

/** `null` clears an optional field. `version` is the one the form loaded. */
export const caseStudyEditSchema = z.strictObject({
  version: z.number().int().min(1),
  title: text(5, 100).optional(),
  sector: text(2, 60).optional(),
  summary: text(10, 300).optional(),
  challenge: text(1, 1500).nullable().optional(),
  approach: text(1, 1500).nullable().optional(),
  result: text(1, 1000).nullable().optional(),
  evidenceUrl: httpsUrl.nullable().optional(),
  clientName: text(1, 120).nullable().optional(),
  projectId: text(1, 40).nullable().optional(),
  consent: z
    .strictObject({
      givenBy: text(2, 100),
      givenOn: day,
      method: z.enum(CONSENT_METHODS),
      reference: text(1, 200).optional(),
      allowsClientName: z.boolean(),
    })
    .optional(),
});

export const caseStudyQuery = z.strictObject({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  status: z.enum(CASE_STUDY_STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
});

export const slugParam = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(70);
