import { Router } from "express";
import type { RequestHandler } from "express";
import { requireHuman } from "../../core/security/turnstile.js";
import type { HumanCheck } from "../../core/security/turnstile.js";
import { leadInputSchema } from "./leads.schema.js";
import type { LeadService } from "./leads.service.js";

interface Deps {
  service: LeadService;
  limiter: RequestHandler;
  humanCheck?: HumanCheck | undefined;
}

/** POST /api/v1/leads: public, unauthenticated, strictly validated and rate limited. */
export function createLeadsRouter({ service, limiter, humanCheck }: Deps): Router {
  const router = Router();

  router.post("/", limiter, requireHuman(humanCheck, "lead"), async (req, res) => {
    // A ZodError thrown here reaches the central error handler as a 400.
    const input = leadInputSchema.parse(req.body);
    await service.submit(input);
    res.status(201).json({ status: "received" });
  });

  return router;
}
