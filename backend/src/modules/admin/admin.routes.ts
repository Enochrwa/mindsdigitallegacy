import { Router } from "express";
import { createStaffGuards } from "./admin.context.js";
import type { AdminDeps } from "./admin.context.js";
import { createImpactAdminRouter } from "./impact.routes.js";
import { createPartnersAdminRouter } from "./partners.routes.js";
import { createCaseStudiesAdminRouter } from "./casestudies.routes.js";
import { createContentAdminRouter } from "./content.routes.js";
import { createGrowthAdminRouter } from "./growth.routes.js";
import { createInternshipsAdminRouter } from "./internships.routes.js";
import { createLearningAdminRouter } from "./learning.routes.js";
import { createMediaAdminRouter } from "./media.routes.js";
import { createMfaRouter } from "./mfa.routes.js";
import { createOrganisationsAdminRouter } from "./organisations.routes.js";
import { createPilotAdminRouter } from "./pilot.routes.js";
import { createProjectsAdminRouter } from "./projects.routes.js";
import { createSystemAdminRouter } from "./system.routes.js";
import { createUsersAdminRouter } from "./users.routes.js";

/** Everything under /api/v1/admin. Each sub-router declares the permission every route needs. */
export function createAdminRouter(deps: AdminDeps): Router {
  const guards = createStaffGuards(deps);
  const router = Router();
  router.use(createMfaRouter(deps, guards));
  router.use(createSystemAdminRouter(deps, guards));
  router.use(createUsersAdminRouter(deps, guards));
  // Declared before the content routes so "/courses/quick" is not read as a course id.
  router.use(createMediaAdminRouter(deps, guards));
  router.use(createContentAdminRouter(deps, guards));
  router.use(createLearningAdminRouter(deps, guards));
  router.use(createGrowthAdminRouter(deps, guards));
  router.use(createInternshipsAdminRouter(deps, guards));
  router.use(createPilotAdminRouter(deps, guards));
  router.use(createProjectsAdminRouter(deps, guards));
  router.use(createCaseStudiesAdminRouter(deps, guards));
  router.use(createPartnersAdminRouter(deps, guards));
  router.use(createImpactAdminRouter(deps, guards));
  router.use(createOrganisationsAdminRouter(deps, guards));
  return router;
}
