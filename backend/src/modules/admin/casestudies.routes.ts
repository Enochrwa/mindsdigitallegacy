import { Router } from "express";
import { AppError } from "../../core/errors.js";
import {
  caseStudyCreateSchema,
  caseStudyEditSchema,
  caseStudyQuery,
} from "../casestudies/casestudies.schema.js";
import type {
  CaseStudy,
  CaseStudyConsent,
  CaseStudyContent,
} from "../casestudies/casestudies.types.js";
import { publishProblems } from "../casestudies/casestudies.rules.js";
import { actorOf } from "./admin.context.js";
import type { AdminDeps, StaffGuards } from "./admin.context.js";
import { objectIdLike } from "./admin.shared.js";

/** What staff see: the whole record, plus what is still missing before it can be published. */
const staffDto = (cs: CaseStudy) => ({ ...cs, publishProblems: publishProblems(cs) });

export function createCaseStudiesAdminRouter(deps: AdminDeps, guards: StaffGuards): Router {
  const router = Router();
  const svc = deps.caseStudies;
  const idOf = (v: unknown): string => objectIdLike.parse(v);

  router.get("/case-studies", ...guards.with("casestudies:manage"), async (req, res) => {
    const page = await svc.list(caseStudyQuery.parse(req.query));
    res.json({ ...page, items: page.items.map(staffDto) });
  });

  router.get("/case-studies/:id", ...guards.with("casestudies:manage"), async (req, res) => {
    res.json({ caseStudy: staffDto(await svc.get(idOf(req.params["id"]))) });
  });

  router.post("/case-studies", ...guards.with("casestudies:manage"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    const body = caseStudyCreateSchema.parse(req.body);
    const content: CaseStudyContent = {
      title: body.title,
      sector: body.sector,
      summary: body.summary,
      challenge: body.challenge,
      approach: body.approach,
      result: body.result,
      evidenceUrl: body.evidenceUrl,
      clientName: body.clientName,
      projectId: body.projectId,
    };
    const cs = await svc.create(content, actor.user.id);
    await actor.record("admin.casestudy.create", { targetType: "case_study", targetId: cs.id });
    res.status(201).json({ caseStudy: staffDto(cs) });
  });

  router.put("/case-studies/:id", ...guards.with("casestudies:manage"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    const { version, consent, ...rest } = caseStudyEditSchema.parse(req.body);
    const patch: Partial<CaseStudyContent> & { consent?: CaseStudyConsent } = {};
    // `null` means "clear this field"; the repository unsets what it is given as undefined.
    for (const [key, value] of Object.entries(rest) as [
      keyof CaseStudyContent,
      string | null | undefined,
    ][]) {
      if (value === undefined) continue;
      (patch as Record<string, unknown>)[key] = value === null ? undefined : value;
    }
    if (consent !== undefined) {
      if (new Date(`${consent.givenOn}T00:00:00Z`).getTime() > deps.now().getTime() + 24 * 3600_000)
        throw new AppError(400, "VALIDATION_ERROR", "The consent date cannot be in the future.");
      patch.consent = {
        givenBy: consent.givenBy,
        givenOn: consent.givenOn,
        method: consent.method,
        allowsClientName: consent.allowsClientName,
        ...(consent.reference === undefined ? {} : { reference: consent.reference }),
        recordedBy: actor.user.id,
        recordedAt: deps.now(),
      };
    }
    const cs = await svc.update(idOf(req.params["id"]), version, patch);
    await actor.record("admin.casestudy.update", {
      targetType: "case_study",
      targetId: cs.id,
      detail: [...Object.keys(rest), ...(consent === undefined ? [] : ["consent"])].join(","),
    });
    res.json({ caseStudy: staffDto(cs) });
  });

  router.post(
    "/case-studies/:id/publish",
    ...guards.with("casestudies:manage"),
    async (req, res) => {
      const actor = actorOf(deps, req, res);
      const cs = await svc.publish(idOf(req.params["id"]));
      await actor.record("admin.casestudy.publish", {
        targetType: "case_study",
        targetId: cs.id,
        detail: "published",
      });
      res.json({ caseStudy: staffDto(cs) });
    },
  );

  router.post(
    "/case-studies/:id/unpublish",
    ...guards.with("casestudies:manage"),
    async (req, res) => {
      const actor = actorOf(deps, req, res);
      const cs = await svc.unpublish(idOf(req.params["id"]));
      await actor.record("admin.casestudy.publish", {
        targetType: "case_study",
        targetId: cs.id,
        detail: "unpublished",
      });
      res.json({ caseStudy: staffDto(cs) });
    },
  );

  router.post(
    "/case-studies/:id/withdraw-consent",
    ...guards.with("casestudies:manage"),
    async (req, res) => {
      const actor = actorOf(deps, req, res);
      const cs = await svc.withdrawConsent(idOf(req.params["id"]));
      await actor.record("admin.casestudy.publish", {
        targetType: "case_study",
        targetId: cs.id,
        detail: "consent withdrawn, unpublished",
      });
      res.json({ caseStudy: staffDto(cs) });
    },
  );

  router.delete("/case-studies/:id", ...guards.with("casestudies:manage"), async (req, res) => {
    const actor = actorOf(deps, req, res);
    await svc.remove(idOf(req.params["id"]));
    await actor.record("admin.casestudy.delete", {
      targetType: "case_study",
      targetId: idOf(req.params["id"]),
    });
    res.status(204).end();
  });

  return router;
}
