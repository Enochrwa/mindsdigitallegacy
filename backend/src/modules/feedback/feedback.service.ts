import { z } from "zod";
import { notFound } from "../../core/errors.js";
import { ipPrefix } from "../../core/security/tokens.js";
import type { AuditLog } from "../audit/audit.js";
import type { RequestContext } from "../auth/auth.service.js";
import { FEEDBACK_CATEGORIES, FEEDBACK_STATUSES } from "./feedback.types.js";
import type { Feedback, FeedbackRepository } from "./feedback.types.js";

/** A page path of this site: letters, digits and a few separators. No query string, no other site's address. */
const PATH = /^\/(?!\/)[A-Za-z0-9/_\-.$]{0,150}$/;

export const feedbackSchema = z.strictObject({
  category: z.enum(FEEDBACK_CATEGORIES),
  rating: z.number().int().min(1).max(5).optional(),
  message: z.string().trim().min(5, "Tell us a little more").max(2000),
  path: z.string().trim().regex(PATH).default("/"),
});
export type FeedbackInput = z.infer<typeof feedbackSchema>;

export const feedbackStatusSchema = z.strictObject({
  status: z.enum(FEEDBACK_STATUSES),
  note: z.string().trim().max(1000).optional(),
});

export interface FeedbackDeps {
  feedback: FeedbackRepository;
  audit: AuditLog;
  now?: () => Date;
}

export function createFeedbackService(deps: FeedbackDeps) {
  const now = deps.now ?? ((): Date => new Date());
  return {
    async submit(userId: string, input: FeedbackInput): Promise<void> {
      await deps.feedback.create({
        userId,
        category: input.category,
        rating: input.rating,
        message: input.message,
        path: input.path,
        createdAt: now(),
      });
    },

    async setStatus(
      id: string,
      patch: { status: Feedback["status"]; note?: string | undefined },
      staffId: string,
      ctx: RequestContext,
    ): Promise<Feedback> {
      const updated = await deps.feedback.setStatus(id, {
        status: patch.status,
        staffNote: patch.note,
        by: staffId,
        at: now(),
      });
      if (updated === null) throw notFound();
      await deps.audit.append({
        at: now(),
        actorId: staffId,
        action: "admin.feedback.update",
        requestId: ctx.requestId,
        ipPrefix: ipPrefix(ctx.ip),
        outcome: "success",
        meta: { targetType: "feedback", targetId: id, detail: patch.status },
      });
      return updated;
    },
  };
}
export type FeedbackService = ReturnType<typeof createFeedbackService>;
