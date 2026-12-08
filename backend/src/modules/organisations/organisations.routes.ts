import { Router } from "express";
import type { RequestHandler } from "express";
import type { SessionCookieConfig } from "../../core/http/cookies.js";
import { notFound } from "../../core/errors.js";
import { authLocals, requireAuth } from "../auth/auth.middleware.js";
import type { AuthService } from "../auth/auth.service.js";
import { toCsv } from "../admin/admin.shared.js";
import { acceptSchema, inviteTokenParam, sharingSchema } from "./organisations.schema.js";
import { reportRows } from "./organisations.rules.js";
import type { OrganisationService } from "./organisations.service.js";
import type { Membership } from "./organisations.types.js";

interface Deps {
  auth: AuthService;
  cookie: SessionCookieConfig;
  organisations: OrganisationService;
  limiter: RequestHandler;
  inviteLimiter: RequestHandler;
  now: () => Date;
}

/** The member's own view of a membership. No token hash, no other people's data. */
const membershipDto = (m: Membership) => ({
  id: m.id,
  organisationId: m.organisationId,
  status: m.status,
  shareProgress: m.shareProgress ?? null,
  joinedAt: m.joinedAt,
});

const idParam = (v: unknown): string => {
  if (typeof v !== "string" || v.length === 0 || v.length > 40) throw notFound();
  return v;
};

/** Learner and manager side of group training (Sprint 9, B7). Staff-side management is in the admin router. */
export function createOrganisationsRouter({
  auth,
  cookie,
  organisations,
  limiter,
  inviteLimiter,
  now,
}: Deps): Router {
  const router = Router();
  const required = requireAuth(auth, cookie);
  router.use(limiter);

  /* ----- Invitation: preview needs only the link; accepting needs the invited person's own account ----- */

  router.get("/invitations/:token", inviteLimiter, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(await organisations.previewInvitation(inviteTokenParam.parse(req.params["token"])));
  });

  router.post("/invitations/:token/accept", inviteLimiter, required, async (req, res) => {
    const { user } = authLocals(res);
    const { shareProgress } = acceptSchema.parse(req.body);
    const m = await organisations.accept(
      inviteTokenParam.parse(req.params["token"]),
      user,
      shareProgress,
    );
    res.status(201).json({ membership: membershipDto(m) });
  });

  /* ----- Own memberships ----- */

  router.get("/mine", required, async (_req, res) => {
    const { user } = authLocals(res);
    const rows = await organisations.mine(user.id);
    res.json({
      items: rows.map((r) => ({ ...membershipDto(r.membership), organisation: r.organisation })),
    });
  });

  router.put("/memberships/:id/sharing", required, async (req, res) => {
    const { user } = authLocals(res);
    const { shareProgress } = sharingSchema.parse(req.body);
    const m = await organisations.setSharing(idParam(req.params["id"]), user.id, shareProgress);
    res.json({ membership: membershipDto(m) });
  });

  router.delete("/memberships/:id", required, async (req, res) => {
    const { user } = authLocals(res);
    await organisations.leave(idParam(req.params["id"]), user.id);
    res.status(204).end();
  });

  /* ----- Managers: only the organisations they are listed on ----- */

  router.get("/managed", required, async (_req, res) => {
    const { user } = authLocals(res);
    const orgs = await organisations.managed(user.id);
    res.json({ items: orgs.map((o) => ({ id: o.id, name: o.name })) });
  });

  router.get("/:id/report.csv", required, async (req, res) => {
    const { user } = authLocals(res);
    const report = await organisations.reportForManager(idParam(req.params["id"]), user.id);
    const [head, ...rows] = reportRows(report);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="training-report-${now().toISOString().slice(0, 10)}.csv"`,
    );
    res.setHeader("Cache-Control", "private, no-store");
    res.send(toCsv(head ?? [], rows));
  });

  router.get("/:id/report", required, async (req, res) => {
    const { user } = authLocals(res);
    res.setHeader("Cache-Control", "private, no-store");
    res.json({ report: await organisations.reportForManager(idParam(req.params["id"]), user.id) });
  });

  return router;
}
