import type { RequestHandler } from "express";
import { Router } from "express";
import { z } from "zod";
import type { PilotService } from "./pilot.service.js";

interface Deps {
  pilot: PilotService;
  /** The code check is a guessing target: tight limit. */
  checkLimiter: RequestHandler;
}

/** Public: what the sign-up page needs to know about the pilot. Nothing here is personal data. */
export function createPilotRouter({ pilot, checkLimiter }: Deps): Router {
  const router = Router();

  router.get("/", async (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=30, stale-while-revalidate=120");
    res.json(await pilot.publicStatus());
  });

  router.post("/invite/check", checkLimiter, async (req, res) => {
    const { code } = z.strictObject({ code: z.string().trim().max(20) }).parse(req.body);
    res.json({ valid: await pilot.checkCode(code) });
  });

  return router;
}
