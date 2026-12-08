import { z } from "zod";
import { ORGANISATION_STATUSES } from "./organisations.types.js";

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const slug = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(80);
const email = z.string().trim().toLowerCase().pipe(z.email().max(254));

export const organisationCreateSchema = z.strictObject({
  name: text(2, 120),
  contactName: text(2, 120),
  contactEmail: email,
  courseSlugs: z.array(slug).min(1).max(10),
});

export const organisationPatchSchema = z.strictObject({
  name: text(2, 120).optional(),
  contactName: text(2, 120).optional(),
  contactEmail: email.optional(),
  courseSlugs: z.array(slug).min(1).max(10).optional(),
  status: z.enum(ORGANISATION_STATUSES).optional(),
});

export const inviteSchema = z.strictObject({
  entries: z
    .array(z.strictObject({ email, name: text(1, 120).optional() }))
    .min(1)
    .max(200),
});

export const managerSchema = z.strictObject({ email });

export const sharingSchema = z.strictObject({ shareProgress: z.boolean() });

export const acceptSchema = z.strictObject({ shareProgress: z.boolean() });

export const inviteTokenParam = z.string().regex(/^[A-Za-z0-9_-]{20,64}$/);
