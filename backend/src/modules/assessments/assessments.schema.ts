import { z } from "zod";
import { MAX_FEEDBACK, MAX_SUBMISSION_TEXT } from "./assessments.types.js";

export const submitQuizBody = z.strictObject({
  /** A random value the browser makes once per submit, so a retry after a dropped connection is not a second attempt. */
  idempotencyKey: z
    .string()
    .regex(/^[A-Za-z0-9_-]{8,64}$/, "Use 8 to 64 letters, numbers, - or _."),
  answers: z
    .record(z.string().min(1).max(24), z.array(z.string().min(1).max(24)).min(1).max(8))
    .refine((a) => Object.keys(a).length <= 40, "Too many answers."),
});

export const submitAssignmentBody = z
  .strictObject({
    text: z.string().trim().min(1).max(MAX_SUBMISSION_TEXT).optional(),
    link: z
      .url({ protocol: /^https$/ })
      .max(500)
      .optional(),
  })
  .refine((v) => v.text !== undefined || v.link !== undefined, {
    message: "Write your answer or add a link.",
  });

export const reviewBody = z.strictObject({
  decision: z.enum(["accepted", "needs_revision"]),
  feedback: z.string().trim().min(1).max(MAX_FEEDBACK).optional(),
});
