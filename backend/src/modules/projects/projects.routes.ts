import { Router } from "express";
import type { RequestHandler } from "express";
import type { ProjectService } from "./projects.service.js";
import { reviewSchema, reviewTokenParam } from "./projects.schema.js";

interface Deps {
  projects: ProjectService;
  limiter: RequestHandler;
}

/**
 * The client's one-time satisfaction link. Public by design: the token in the address is the only credential, it
 * works once, and it expires. Unknown, used and expired links all answer the same way.
 */
export function createReviewRouter({ projects, limiter }: Deps): Router {
  const router = Router();
  router.use(limiter);

  router.get("/:token", async (req, res) => {
    const token = reviewTokenParam.parse(req.params["token"]);
    res.setHeader("Cache-Control", "no-store");
    res.json(await projects.previewReview(token));
  });

  router.post("/:token", async (req, res) => {
    const token = reviewTokenParam.parse(req.params["token"]);
    const body = reviewSchema.parse(req.body);
    await projects.submitReview(token, {
      rating: body.rating,
      comment: body.comment,
      wouldRecommend: body.wouldRecommend,
    });
    res.status(201).json({ received: true });
  });

  return router;
}

