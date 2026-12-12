import { Router } from "express";
import { impactEntryQuery, impactEntrySchema } from "../impact/impact.schema.js";
import { reportRows } from "../impact/impact.rules.js";
import { actorOf } from "./admin.context.js";
import type { AdminDeps, StaffGuards } from "./admin.context.js";
import { objectIdLike, toCsv } from "./admin.shared.js";

export function createImpactAdminRouter(deps: AdminDeps, guards: StaffGuards): Router {
  const router = Router();
  const svc = deps.impact;

  router.get("/impact", ...guards.with("impact:read"), async (_req, res) => {
    res.json({ report: await svc.report() });
  });

  /** One row per figure with its source and whether it is measured or staff-entered. Cells are formula-safe. */
  router.get("/impact/export.csv", ...guards.with("impact:read"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    const report = await svc.report();
    const csv = toCsv(
      ["Measure", "Figure", "Value", "Unit", "Basis", "Source", "Note", "As of"],
      reportRows(report),
    );
    await actor.record("admin.impact.export", { targetType: "impact", detail: "csv" });
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="mdl-impact.csv"');
    res.send(csv);
  });

  router.get("/impact/entries", ...guards.with("impact:read"), async (req, res) => {
    res.json(await svc.listEntries(impactEntryQuery.parse(req.query)));
  });

  router.post("/impact/entries", ...guards.with("impact:manage"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    const entry = await svc.addEntry(impactEntrySchema.parse(req.body), actor.user.id);
    await actor.record("admin.impact.entry", {
      targetType: "impact_entry",
      targetId: entry.id,
      detail: entry.kind,
    });
    res.status(201).json({ entry });
  });

  router.delete("/impact/entries/:id", ...guards.with("impact:manage"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    const id = objectIdLike.parse(req.params["id"]);
    await svc.removeEntry(id);
    await actor.record("admin.impact.entry", {
      targetType: "impact_entry",
      targetId: id,
      detail: "deleted",
    });
    res.status(204).end();
  });

  return router;
}
