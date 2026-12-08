import { Router } from "express";
import { z } from "zod";
import {
  inviteSchema,
  managerSchema,
  organisationCreateSchema,
  organisationPatchSchema,
} from "../organisations/organisations.schema.js";
import { reportRows } from "../organisations/organisations.rules.js";
import { actorOf } from "./admin.context.js";
import type { AdminDeps, StaffGuards } from "./admin.context.js";
import { objectIdLike, toCsv } from "./admin.shared.js";

export function createOrganisationsAdminRouter(deps: AdminDeps, guards: StaffGuards): Router {
  const router = Router();
  const svc = deps.organisations;
  const idOf = (v: unknown): string => objectIdLike.parse(v);

  /** Staff see who is on the list and what each person decided about sharing, never their learning. */
  async function detail(id: string) {
    const { organisation, memberships, managers } = await svc.get(id);
    return {
      organisation,
      managers: managers.map((u) => ({ id: u.id, displayName: u.displayName, email: u.email })),
      members: memberships.map((m) => ({
        id: m.id,
        email: m.email,
        name: m.name,
        status: m.status,
        shareProgress: m.shareProgress ?? null,
        invitedAt: m.invitedAt,
        expiresAt: m.expiresAt,
        joinedAt: m.joinedAt,
      })),
    };
  }

  router.get("/organisations", ...guards.with("organisations:read"), async (_req, res) => {
    res.json({ items: await svc.list() });
  });

  router.post("/organisations", ...guards.with("organisations:manage"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    const org = await svc.create(organisationCreateSchema.parse(req.body), actor.user.id);
    await actor.record("admin.organisation.create", {
      targetType: "organisation",
      targetId: org.id,
    });
    res.status(201).json(await detail(org.id));
  });

  router.get("/organisations/:id", ...guards.with("organisations:read"), async (req, res) => {
    res.json(await detail(idOf(req.params["id"])));
  });

  router.patch("/organisations/:id", ...guards.with("organisations:manage"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    const patch = organisationPatchSchema.parse(req.body);
    const clean: Parameters<typeof svc.update>[1] = {};
    if (patch.name !== undefined) clean.name = patch.name;
    if (patch.contactName !== undefined) clean.contactName = patch.contactName;
    if (patch.contactEmail !== undefined) clean.contactEmail = patch.contactEmail;
    if (patch.courseSlugs !== undefined) clean.courseSlugs = patch.courseSlugs;
    if (patch.status !== undefined) clean.status = patch.status;
    const org = await svc.update(idOf(req.params["id"]), clean);
    await actor.record("admin.organisation.update", {
      targetType: "organisation",
      targetId: org.id,
      detail: Object.keys(patch).join(","),
    });
    res.json(await detail(org.id));
  });

  router.post(
    "/organisations/:id/managers",
    ...guards.with("organisations:manage"),
    async (req, res) => {
      const actor = actorOf(deps, req, res);
      const { email } = managerSchema.parse(req.body);
      const org = await svc.addManager(idOf(req.params["id"]), email);
      await actor.record("admin.organisation.member", {
        targetType: "organisation",
        targetId: org.id,
        detail: "manager added",
      });
      res.status(201).json(await detail(org.id));
    },
  );

  router.delete(
    "/organisations/:id/managers/:userId",
    ...guards.with("organisations:manage"),
    async (req, res) => {
      const actor = actorOf(deps, req, res);
      const org = await svc.removeManager(idOf(req.params["id"]), idOf(req.params["userId"]));
      await actor.record("admin.organisation.member", {
        targetType: "organisation",
        targetId: org.id,
        detail: "manager removed",
      });
      res.json(await detail(org.id));
    },
  );

  router.post(
    "/organisations/:id/invitations",
    ...guards.with("organisations:manage"),
    async (req, res) => {
      const actor = actorOf(deps, req, res);
      const { entries } = inviteSchema.parse(req.body);
      const result = await svc.invite(
        idOf(req.params["id"]),
        entries.map((e) => ({ email: e.email, name: e.name })),
      );
      await actor.record("admin.organisation.invite", {
        targetType: "organisation",
        targetId: idOf(req.params["id"]),
        detail: `invited ${String(result.invited)}, skipped ${String(result.skipped)}`,
      });
      res.status(201).json({ ...result, ...(await detail(idOf(req.params["id"]))) });
    },
  );

  router.post(
    "/organisations/:id/members/:memberId/resend",
    ...guards.with("organisations:manage"),
    async (req, res) => {
      const actor = actorOf(deps, req, res);
      await svc.resend(idOf(req.params["memberId"]));
      await actor.record("admin.organisation.invite", {
        targetType: "organisation",
        targetId: idOf(req.params["id"]),
        detail: "resent",
      });
      res.status(202).json({ sent: true });
    },
  );

  router.delete(
    "/organisations/:id/members/:memberId",
    ...guards.with("organisations:manage"),
    async (req, res) => {
      const actor = actorOf(deps, req, res);
      await svc.removeMember(idOf(req.params["memberId"]), actor.user.id);
      await actor.record("admin.organisation.member", {
        targetType: "organisation",
        targetId: idOf(req.params["id"]),
        detail: "member removed",
      });
      res.status(204).end();
    },
  );

  /** The same consent-limited report a manager gets: staff do not see more than the organisation does. */
  router.get(
    "/organisations/:id/report",
    ...guards.with("organisations:read"),
    async (req, res) => {
      res.json({ report: await svc.report(idOf(req.params["id"])) });
    },
  );

  router.get(
    "/organisations/:id/report.csv",
    ...guards.with("organisations:read"),
    async (req, res) => {
      const actor = actorOf(deps, req, res);
      const report = await svc.report(idOf(req.params["id"]));
      const [head, ...rows] = reportRows(report);
      await actor.record("admin.export", {
        targetType: "organisation_report",
        targetId: z.string().parse(req.params["id"]),
        detail: `${String(report.learners.length)} sharing members`,
      });
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="training-report-${deps.now().toISOString().slice(0, 10)}.csv"`,
      );
      res.send(toCsv(head ?? [], rows));
    },
  );

  return router;
}
