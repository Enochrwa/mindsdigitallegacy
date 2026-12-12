import { Router } from "express";
import {
  partnerCreateSchema,
  partnerEditSchema,
  partnerLinkLeadSchema,
  partnerNoteSchema,
  partnerQuery,
} from "../partners/partners.schema.js";
import type { Partner, PartnerEdit } from "../partners/partners.types.js";
import { editProblems } from "../partners/partners.rules.js";
import { actorOf } from "./admin.context.js";
import type { AdminDeps, StaffGuards } from "./admin.context.js";
import { objectIdLike } from "./admin.shared.js";

/** Staff see the whole record, plus what would block marking it as working right now. */
const staffDto = (p: Partner) => ({
  ...p,
  workingBlockers: editProblems(p, { status: "working" }),
});

export function createPartnersAdminRouter(deps: AdminDeps, guards: StaffGuards): Router {
  const router = Router();
  const svc = deps.partners;
  const idOf = (v: unknown): string => objectIdLike.parse(v);

  router.get("/partners", ...guards.with("partners:read"), async (req, res) => {
    const page = await svc.list(partnerQuery.parse(req.query));
    res.json({ ...page, items: page.items.map(staffDto) });
  });

  router.get("/partners/:id", ...guards.with("partners:read"), async (req, res) => {
    res.json({ partner: staffDto(await svc.get(idOf(req.params["id"]))) });
  });

  router.post("/partners", ...guards.with("partners:manage"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    const p = await svc.create(partnerCreateSchema.parse(req.body), actor.user.id);
    await actor.record("admin.partner.create", { targetType: "partner", targetId: p.id });
    res.status(201).json({ partner: staffDto(p) });
  });

  router.put("/partners/:id", ...guards.with("partners:manage"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    const { version, ...rest } = partnerEditSchema.parse(req.body);
    const edit: PartnerEdit = {};
    for (const [k, v] of Object.entries(rest)) {
      if (v !== undefined) (edit as Record<string, unknown>)[k] = v;
    }
    const p = await svc.update(idOf(req.params["id"]), version, edit, actor.user.id);
    await actor.record("admin.partner.update", {
      targetType: "partner",
      targetId: p.id,
      detail: Object.keys(rest).join(","),
    });
    res.json({ partner: staffDto(p) });
  });

  router.post("/partners/:id/leads", ...guards.with("partners:manage"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    const { leadId } = partnerLinkLeadSchema.parse(req.body);
    const p = await svc.linkLead(idOf(req.params["id"]), leadId);
    await actor.record("admin.partner.update", {
      targetType: "partner",
      targetId: p.id,
      detail: "leadIds",
    });
    res.json({ partner: staffDto(p) });
  });

  router.post("/partners/:id/notes", ...guards.with("partners:manage"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    const { kind, text } = partnerNoteSchema.parse(req.body);
    const p = await svc.addNote(idOf(req.params["id"]), kind, text, actor.user.id);
    await actor.record("admin.partner.note", {
      targetType: "partner",
      targetId: p.id,
      detail: kind,
    });
    res.status(201).json({ partner: staffDto(p) });
  });

  router.delete("/partners/:id", ...guards.with("partners:manage"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    await svc.remove(idOf(req.params["id"]));
    await actor.record("admin.partner.delete", {
      targetType: "partner",
      targetId: idOf(req.params["id"]),
    });
    res.status(204).end();
  });

  return router;
}
