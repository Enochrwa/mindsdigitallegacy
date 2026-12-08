import { Router } from "express";
import type { CaseStudyService } from "./casestudies.service.js";
import { slugParam } from "./casestudies.schema.js";

/** Public, read-only: published case studies with the client's consent on record, and nothing else. */
export function createCaseStudiesRouter(service: CaseStudyService): Router {
  const router = Router();
  const cache = (res: { setHeader(n: string, v: string): void }): void =>
    res.setHeader("Cache-Control", "public, max-age=30, must-revalidate");

  router.get("/", async (_req, res) => {
    cache(res);
    res.json({ items: await service.publicList() });
  });
  router.get("/:slug", async (req, res) => {
    cache(res);
    res.json({ caseStudy: await service.publicGet(slugParam.parse(req.params["slug"])) });
  });
  return router;
}
