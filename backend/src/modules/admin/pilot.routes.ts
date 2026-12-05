import { Router } from "express";
import { z } from "zod";
import { FEEDBACK_CATEGORIES, FEEDBACK_STATUSES } from "../feedback/feedback.types.js";
import { feedbackStatusSchema } from "../feedback/feedback.service.js";
import { INVITE_STATUSES } from "../pilot/pilot.types.js";
import { actorOf } from "./admin.context.js";
import type { AdminDeps, StaffGuards } from "./admin.context.js";
import { objectIdLike, pageQuery } from "./admin.shared.js";

const inviteEntry = z.strictObject({
  label: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()).optional(),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});

/** Pilot cohort: invitations, the feedback inbox and the readout (Sprint 7). */
export function createPilotAdminRouter(deps: AdminDeps, guards: StaffGuards): Router {
  const router = Router();
  const idOf = (v: unknown): string => objectIdLike.parse(v);

  // ============ Cohort and invitations ============
  router.get("/pilot/summary", ...guards.with("pilot:read"), async (_req, res) => {
    res.json(await deps.pilot.summary());
  });

  router.get("/pilot/invites", ...guards.with("pilot:read"), async (req, res) => {
    const q = z
      .strictObject({
        ...pageQuery,
        status: z.enum([...INVITE_STATUSES, "expired"]).optional(),
        q: z.string().trim().max(80).optional(),
      })
      .parse(req.query);
    const page = await deps.pilot.list(q);
    res.json({
      ...page,
      // Staff see the code (they hand it over) and the label; the account that used it is an opaque id.
      items: page.items.map((i) => ({
        id: i.id,
        code: i.code,
        label: i.label,
        email: i.email,
        status: i.status,
        createdAt: i.createdAt,
        expiresAt: i.expiresAt,
        usedAt: i.usedAt,
        mailedAt: i.mailedAt,
      })),
    });
  });

  router.post("/pilot/invites", ...guards.with("pilot:manage"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    const { entries } = z
      .strictObject({ entries: z.array(inviteEntry).min(1).max(50) })
      .parse(req.body);
    const created = await deps.pilot.create(entries, actor.user.id, actor.ctx);
    res.status(201).json({
      items: created.map((i) => ({ id: i.id, code: i.code, label: i.label, email: i.email })),
    });
  });

  router.post("/pilot/invites/:id/revoke", ...guards.with("pilot:manage"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    await deps.pilot.revoke(idOf(req.params["id"]), actor.user.id, actor.ctx);
    res.status(204).end();
  });

  router.post("/pilot/invites/:id/send", ...guards.with("pilot:manage"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    await deps.pilot.send(idOf(req.params["id"]), actor.user.id, actor.ctx);
    res.status(204).end();
  });

  // ============ Readout ============
  router.get("/pilot/readout", ...guards.with("pilot:read"), async (req, res) => {
    const { days } = z
      .strictObject({ days: z.coerce.number().int().min(1).max(365).default(30) })
      .parse(req.query);
    res.json(await deps.readout(days));
  });

  // ============ Feedback inbox ============
  router.get("/feedback", ...guards.with("feedback:read"), async (req, res) => {
    const q = z
      .strictObject({
        ...pageQuery,
        status: z.enum(FEEDBACK_STATUSES).optional(),
        category: z.enum(FEEDBACK_CATEGORIES).optional(),
      })
      .parse(req.query);
    const page = await deps.feedback.list(q);
    const people = new Map(
      (
        await Promise.all(
          [...new Set(page.items.map((f) => f.userId))].map((u) => deps.users.findById(u)),
        )
      )
        .filter((u) => u !== null)
        .map((u) => [u.id, u]),
    );
    res.json({
      ...page,
      items: page.items.map((f) => ({
        id: f.id,
        category: f.category,
        rating: f.rating,
        message: f.message,
        path: f.path,
        status: f.status,
        createdAt: f.createdAt,
        handledAt: f.handledAt,
        staffNote: f.staffNote,
        user: people.get(f.userId)
          ? {
              id: f.userId,
              displayName: people.get(f.userId)?.displayName,
              email: people.get(f.userId)?.email,
            }
          : { id: f.userId },
      })),
      summary: await deps.feedback.summary(),
    });
  });

  router.patch("/feedback/:id", ...guards.with("feedback:manage"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    const body = feedbackStatusSchema.parse(req.body);
    const updated = await deps.feedbackService.setStatus(
      idOf(req.params["id"]),
      { status: body.status, note: body.note },
      actor.user.id,
      actor.ctx,
    );
    res.json({ id: updated.id, status: updated.status, staffNote: updated.staffNote });
  });

  return router;
}
