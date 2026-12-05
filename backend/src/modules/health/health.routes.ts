import { Router } from "express";

interface Deps {
  isDbReady: () => boolean;
}

/**
 * Liveness (`/health`) says the process is up. Readiness (`/ready`) says it can serve traffic
 * (database connected). Neither reveals versions, uptime or dependency details, which would help
 * an attacker fingerprint the service.
 */
export function createHealthRouter({ isDbReady }: Deps): Router {
  const router = Router();

  router.get("/health", (_req, res) => {
    res.status(200).json({ status: "ok" });
  });

  router.get("/ready", (_req, res) => {
    if (isDbReady()) {
      res.status(200).json({ status: "ready" });
    } else {
      res.status(503).json({ status: "unavailable" });
    }
  });

  /**
   * For the public status page: one word, nothing about versions or dependencies. "degraded" means the API is
   * up but cannot reach its database, so sign-in and learning will fail. Cached briefly so a busy status page
   * cannot become load.
   */
  router.get("/status", (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=15");
    res.status(200).json({
      status: isDbReady() ? "operational" : "degraded",
      checkedAt: new Date().toISOString(),
    });
  });

  return router;
}
