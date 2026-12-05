import type { RequestHandler } from "express";
import { Router } from "express";
import type { SessionCookieConfig } from "../../core/http/cookies.js";
import { authLocals, requireAuth } from "../auth/auth.middleware.js";
import type { AuthService } from "../auth/auth.service.js";
import { feedbackSchema } from "./feedback.service.js";
import type { FeedbackService } from "./feedback.service.js";

interface Deps {
  auth: AuthService;
  cookie: SessionCookieConfig;
  feedback: FeedbackService;
  limiter: RequestHandler;
}

export function createFeedbackRouter({ auth, cookie, feedback, limiter }: Deps): Router {
  const router = Router();
  /** Signed-in people only: it keeps spam out and lets staff reply. */
  router.post("/", requireAuth(auth, cookie), limiter, async (req, res) => {
    await feedback.submit(authLocals(res).user.id, feedbackSchema.parse(req.body));
    res.status(201).json({ status: "received" });
  });
  return router;
}
