import { Router } from "express";
import type { PartnerService } from "./partners.service.js";

/** Public, read-only: partners who are working with us under a signed agreement and agreed to be named. */
export function createPartnersRouter(service: PartnerService): Router {
  const router = Router();
  router.get("/", async (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=60, must-revalidate");
    res.json({ items: await service.publicList() });
  });
  return router;
}
