import type { RequestHandler } from "express";
import { Router } from "express";
import { z } from "zod";
import { AppError, getRequestId } from "../../core/errors.js";
import type { SessionCookieConfig } from "../../core/http/cookies.js";
import { authLocals, contextOf, requireAuth } from "../auth/auth.middleware.js";
import type { AuthService } from "../auth/auth.service.js";
import { authorize } from "../auth/policy.js";
import type { User } from "../users/users.types.js";
import { slugParam } from "../courses/courses.schema.js";
import type { CertificatesService } from "./certificates.service.js";

interface Deps {
  auth: AuthService;
  certificates: CertificatesService;
  cookie: SessionCookieConfig;
  writeLimiter: RequestHandler;
  /** Limits the public verification route, which anyone can call. */
  verifyLimiter: RequestHandler;
}

export function createCertificatesRouter({
  auth,
  certificates,
  cookie,
  writeLimiter,
  verifyLimiter,
}: Deps): Router {
  const router = Router();
  const required = requireAuth(auth, cookie);
  const guard = (user: User, action: "learning:read" | "learning:write"): void => {
    if (!authorize(user, action, { ownerId: user.id }))
      throw new AppError(403, "FORBIDDEN", "You are not allowed to do that.");
  };

  router.get("/certificates", required, async (_req, res) => {
    const { user } = authLocals(res);
    guard(user, "learning:read");
    res.json({ items: await certificates.mine(user.id) });
  });

  router.post("/courses/:slug/certificate", required, writeLimiter, async (req, res) => {
    const { user } = authLocals(res);
    guard(user, "learning:write");
    const certificate = await certificates.claim(
      user.id,
      slugParam.parse(req.params["slug"]),
      contextOf(req, getRequestId(res)),
    );
    res.status(201).json({ certificate });
  });

  router.put("/certificates/:id/visibility", required, writeLimiter, async (req, res) => {
    const { user } = authLocals(res);
    guard(user, "learning:write");
    const { hidden } = z.strictObject({ hidden: z.boolean() }).parse(req.body);
    const certificate = await certificates.setHidden(
      user.id,
      z.string().min(1).max(40).parse(req.params["id"]),
      hidden,
      contextOf(req, getRequestId(res)),
    );
    res.json({ certificate });
  });

  /** Public. Never cached (the global no-store header applies), so a revocation shows at once. */
  router.get("/certificates/:publicId", verifyLimiter, async (req, res) => {
    // Any text is accepted here and handed to the service, which answers the same way for every id it cannot verify.
    const id = z.string().max(100).parse(req.params["publicId"]);
    res.json({ certificate: await certificates.verify(id) });
  });

  return router;
}
