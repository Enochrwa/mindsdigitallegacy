import { Router } from "express";
import { AppError, notFound } from "../../core/errors.js";
import { can } from "../auth/permissions.js";
import { clientDto, documentDto, projectDto, projectSummaryDto } from "../projects/projects.dto.js";
import {
  documentStatusSchema,
  noteSchema,
  projectEditSchema,
  projectQuery,
  stageSchema,
} from "../projects/projects.schema.js";
import type { ProjectEdit } from "../projects/projects.types.js";
import { actorOf } from "./admin.context.js";
import type { AdminDeps, StaffGuards } from "./admin.context.js";
import { objectIdLike, toCsv } from "./admin.shared.js";

/** Everything under /api/v1/admin for clients and projects (Sprint 9). Reading and writing are separate permissions. */
export function createProjectsAdminRouter(deps: AdminDeps, guards: StaffGuards): Router {
  const router = Router();
  const svc = deps.projects;
  const idOf = (v: unknown): string => objectIdLike.parse(v);

  async function namesOf(ids: (string | undefined)[]): Promise<Record<string, string>> {
    const found = await Promise.all(
      [...new Set(ids.filter((i): i is string => i !== undefined))].map((id) =>
        deps.users.findById(id),
      ),
    );
    return Object.fromEntries(found.filter((u) => u !== null).map((u) => [u.id, u.displayName]));
  }

  async function detail(id: string) {
    const { project, client, documents } = await svc.get(id);
    const staffNames = await namesOf([
      project.ownerId,
      ...project.memberIds,
      ...project.notes.map((n) => n.by),
      ...project.stageHistory.map((h) => h.by),
    ]);
    return projectDto(project, client, documents, staffNames);
  }

  /* ----- Lead to project (B1) ----- */

  router.post("/leads/:id/convert", ...guards.with("projects:manage"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    // Converting changes the lead, so the person must also be allowed to work on leads.
    if (!can(actor.user.roles, "leads:write"))
      throw new AppError(403, "FORBIDDEN", "You are not allowed to do that.");
    const result = await svc.convertLead(idOf(req.params["id"]), actor.user.id);
    if (result.created)
      await actor.record("admin.project.convert", {
        targetType: "project",
        targetId: result.project.id,
        detail: "created from lead",
      });
    res.status(result.created ? 201 : 200).json({
      created: result.created,
      project: projectSummaryDto(result.project, result.client),
      client: clientDto(result.client),
    });
  });

  /** Erasure on request (Law No. 058/2021): the client, their projects, documents and review data. */
  router.delete("/clients/:id", ...guards.with("projects:manage"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    const { projects, documents } = await svc.eraseClient(idOf(req.params["id"]));
    await actor.record("admin.client.erase", {
      targetType: "client",
      targetId: idOf(req.params["id"]),
      detail: `${String(projects)} projects, ${String(documents)} documents`,
    });
    res.json({ erased: true, projects, documents });
  });

  /* ----- List and export ----- */

  router.get("/projects", ...guards.with("projects:read"), async (req, res) => {
    const q = projectQuery.parse(req.query);
    const { page, clients, counts } = await svc.list(q);
    res.json({
      ...page,
      items: page.items.map((p) => projectSummaryDto(p, clients.get(p.clientId))),
      counts,
    });
  });

  /** Who can be put on a project: staff only, and only their names (no emails). Before ":id" like export.csv. */
  router.get("/projects/staff", ...guards.with("projects:read"), async (_req, res) => {
    const found = new Map<string, string>();
    for (const role of ["admin", "support", "editor"] as const) {
      const page = await deps.users.list({ page: 1, pageSize: 100, role, status: "active" });
      for (const u of page.items) found.set(u.id, u.displayName);
    }
    res.json({
      items: [...found]
        .map(([id, displayName]) => ({ id, displayName }))
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    });
  });

  /** Registered before ":id" so "export.csv" is never read as an id. */
  router.get("/projects/export.csv", ...guards.with("export:data"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    if (!can(actor.user.roles, "projects:read"))
      throw new AppError(403, "FORBIDDEN", "You are not allowed to do that.");
    const { page, clients } = await svc.list({
      ...projectQuery.parse(req.query),
      page: 1,
      pageSize: 100,
    });
    const csv = toCsv(
      [
        "projectId",
        "title",
        "client",
        "stage",
        "status",
        "quotedPriceRwf",
        "internalCostRwf",
        "createdAt",
      ],
      page.items.map((p) => [
        p.id,
        p.title,
        clients.get(p.clientId)?.name,
        p.stage,
        p.status,
        p.pricing.quotedPriceRwf,
        p.estimate.internalCostRwf,
        p.createdAt,
      ]),
    );
    await actor.record("admin.export", {
      targetType: "projects",
      detail: `${String(page.items.length)} rows (first page of 100)`,
    });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="mdl-projects-${deps.now().toISOString().slice(0, 10)}.csv"`,
    );
    res.send(csv);
  });

  /* ----- One project (B2) ----- */

  router.get("/projects/:id", ...guards.with("projects:read"), async (req, res) => {
    res.json({ project: await detail(idOf(req.params["id"])) });
  });

  router.put("/projects/:id", ...guards.with("projects:manage"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    const { version, ...body } = projectEditSchema.parse(req.body);
    const edit: ProjectEdit = {};
    if (body.title !== undefined) edit.title = body.title;
    if (body.status !== undefined) edit.status = body.status;
    if (body.scope !== undefined) edit.scope = body.scope;
    if (body.estimate !== undefined)
      edit.estimate = {
        ...(body.estimate.hours === undefined ? {} : { hours: body.estimate.hours }),
        ...(body.estimate.internalCostRwf === undefined
          ? {}
          : { internalCostRwf: body.estimate.internalCostRwf }),
      };
    if (body.pricing !== undefined)
      edit.pricing =
        body.pricing.quotedPriceRwf === undefined
          ? {}
          : { quotedPriceRwf: body.pricing.quotedPriceRwf };
    if (body.ownerId !== undefined) edit.ownerId = body.ownerId;
    if (body.memberIds !== undefined) edit.memberIds = body.memberIds;
    if (body.internPlacementIds !== undefined) edit.internPlacementIds = body.internPlacementIds;
    if (body.organisationId !== undefined) edit.organisationId = body.organisationId;
    if (body.milestones !== undefined)
      edit.milestones = body.milestones.map((m) => ({
        id: m.id,
        title: m.title,
        amountRwf: m.amountRwf,
        status: m.status,
        ...(m.dueOn === undefined ? {} : { dueOn: m.dueOn }),
      }));
    const project = await svc.edit(idOf(req.params["id"]), version, edit);
    await actor.record("admin.project.update", {
      targetType: "project",
      targetId: project.id,
      detail: Object.keys(body).join(","),
    });
    res.json({ project: await detail(project.id) });
  });

  router.post("/projects/:id/stage", ...guards.with("projects:manage"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    const body = stageSchema.parse(req.body);
    const before = await svc.get(idOf(req.params["id"]));
    const project = await svc.moveStage(idOf(req.params["id"]), body.to, actor.user.id, {
      closedReason: body.closedReason,
      reason: body.reason,
    });
    await actor.record("admin.project.stage", {
      targetType: "project",
      targetId: project.id,
      detail: `${before.project.stage} -> ${project.stage}`,
    });
    res.json({ project: await detail(project.id) });
  });

  router.post("/projects/:id/notes", ...guards.with("projects:manage"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    const { kind, text } = noteSchema.parse(req.body);
    const project = await svc.addNote(idOf(req.params["id"]), kind, text, actor.user.id);
    await actor.record("admin.project.note", {
      targetType: "project",
      targetId: project.id,
      detail: kind,
    });
    res.status(201).json({ project: await detail(project.id) });
  });

  /* ----- Proposals and agreements (B3). Upload itself is in projects.upload.routes.ts. ----- */

  router.post(
    "/projects/:id/documents/:docId/status",
    ...guards.with("projects:manage"),
    async (req, res) => {
      const actor = actorOf(deps, req, res);
      const body = documentStatusSchema.parse(req.body);
      const doc = await svc.setDocumentStatus(
        idOf(req.params["id"]),
        idOf(req.params["docId"]),
        body.status,
        { signedByName: body.signedByName, signedOn: body.signedOn },
      );
      await actor.record("admin.project.document", {
        targetType: "project",
        targetId: idOf(req.params["id"]),
        detail: `${doc.kind} ${doc.status}`,
      });
      res.json({ document: documentDto(doc), project: await detail(idOf(req.params["id"])) });
    },
  );

  router.delete(
    "/projects/:id/documents/:docId",
    ...guards.with("projects:manage"),
    async (req, res) => {
      const actor = actorOf(deps, req, res);
      await svc.removeDocument(idOf(req.params["id"]), idOf(req.params["docId"]));
      await actor.record("admin.project.document", {
        targetType: "project",
        targetId: idOf(req.params["id"]),
        detail: "removed",
      });
      res.status(204).end();
    },
  );

  router.get(
    "/projects/:id/documents/:docId/file",
    ...guards.with("projects:read"),
    async (req, res) => {
      const file = await svc.downloadDocument(idOf(req.params["id"]), idOf(req.params["docId"]));
      res.setHeader("Content-Type", file.contentType);
      // A download, never shown in the page: the name is already reduced to safe characters.
      res.setHeader("Content-Disposition", `attachment; filename="${file.fileName}"`);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, no-store");
      res.send(file.bytes);
    },
  );

  /* ----- After delivery (B6) ----- */

  router.post(
    "/projects/:id/review-request",
    ...guards.with("projects:manage"),
    async (req, res) => {
      const actor = actorOf(deps, req, res);
      await svc.requestReview(idOf(req.params["id"]));
      await actor.record("admin.project.review_request", {
        targetType: "project",
        targetId: idOf(req.params["id"]),
      });
      res.status(202).json({ sent: true });
    },
  );

  router.use("/projects/:id", (_req, _res, next) => next(notFound()));
  return router;
}
