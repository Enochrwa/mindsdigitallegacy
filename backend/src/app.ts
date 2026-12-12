import express from "express";
import type { Express } from "express";
import { pinoHttp } from "pino-http";
import type { Env } from "./config/env.js";
import type { Logger } from "./core/logger.js";
import { errorHandler, notFoundHandler } from "./core/http/errorHandler.js";
import { createLimiter } from "./core/http/rateLimit.js";
import { safeError } from "./core/logSafety.js";
import { createMonitor } from "./modules/ops/alerts.js";
import { createMemoryRateStore, hashKey } from "./core/security/rateStore.js";
import type { RateStore } from "./core/security/rateStore.js";
import { rejectUnsafeKeys } from "./core/http/rejectUnsafeKeys.js";
import { requestId } from "./core/http/requestId.js";
import { requireJson } from "./core/http/requireJson.js";
import { corsPolicy, noStore, originGuard, securityHeaders } from "./core/http/security.js";
import { createCspRouter } from "./modules/csp/csp.routes.js";
import { createHealthRouter } from "./modules/health/health.routes.js";
import { createLeadsRouter } from "./modules/leads/leads.routes.js";
import { createLeadService } from "./modules/leads/leads.service.js";
import type { LeadRepository } from "./modules/leads/leads.repository.js";
import type { BreachChecker } from "./core/security/breach.js";
import type { PasswordHasher } from "./core/security/password.js";
import { createTurnstileCheck } from "./core/security/turnstile.js";
import type { HumanCheck } from "./core/security/turnstile.js";
import type { AuditLog } from "./modules/audit/audit.js";
import { createAuthRouter } from "./modules/auth/auth.routes.js";
import { apiPublicUrl, stateKey } from "./modules/oauth/oauth.config.js";
import { createOAuthRouter } from "./modules/oauth/oauth.routes.js";
import { createOAuthService } from "./modules/oauth/oauth.service.js";
import type { OAuthIdentityRepository } from "./modules/oauth/oauth.repository.js";
import type { AvatarRepository } from "./modules/users/avatar.js";
import { createAccountService } from "./modules/auth/account.service.js";
import { createAvatarRouter } from "./modules/users/avatar.routes.js";
import { createProfilesRouter } from "./modules/users/profiles.routes.js";
import type { ProviderAdapter, ProviderId } from "./modules/oauth/oauth.types.js";
import { createSealer } from "./modules/oauth/seal.js";
import { createAuthService } from "./modules/auth/auth.service.js";
import type { AuthTokenRepository } from "./modules/auth/authTokens.js";
import type { Mailer } from "./modules/auth/mailer.js";
import type { SessionRepository } from "./modules/sessions/sessions.types.js";
import { createAssessmentsService } from "./modules/assessments/assessments.service.js";
import type {
  QuizAttemptRepository,
  SubmissionRepository,
} from "./modules/assessments/assessments.repository.js";
import { createCertificatesRouter } from "./modules/certificates/certificates.routes.js";
import { createCertificatesService } from "./modules/certificates/certificates.service.js";
import type { CertificateRepository } from "./modules/certificates/certificates.types.js";
import type { InstructorAgreementRepository } from "./modules/instructors/instructors.types.js";
import { createCoursesRouter } from "./modules/courses/courses.routes.js";
import { createCoursesService } from "./modules/courses/courses.service.js";
import type {
  CatalogueRepository,
  EnrolmentRepository,
  ProgressRepository,
} from "./modules/courses/courses.repository.js";
import { createAccessService } from "./modules/access/access.service.js";
import type { EntitlementRepository, UnlockCodeRepository } from "./modules/access/access.types.js";
import { createAdminRouter } from "./modules/admin/admin.routes.js";
import { createImpactService } from "./modules/impact/impact.service.js";
import { createPartnerService } from "./modules/partners/partners.service.js";
import { createPartnersRouter } from "./modules/partners/partners.routes.js";
import { createCaseStudiesRouter } from "./modules/casestudies/casestudies.routes.js";
import { createCaseStudyService } from "./modules/casestudies/casestudies.service.js";
import type { DeliveryRepositories } from "./modules/delivery/delivery.repositories.js";
import { createOrganisationsRouter } from "./modules/organisations/organisations.routes.js";
import { createOrganisationService } from "./modules/organisations/organisations.service.js";
import { createReviewRouter } from "./modules/projects/projects.routes.js";
import { createProjectService } from "./modules/projects/projects.service.js";
import { createProjectUploadRouter } from "./modules/projects/projects.upload.routes.js";
import { createSecretBox } from "./modules/admin/totp.js";
import type { CatalogueAdminRepository } from "./modules/courses/courses.admin.js";
import type { LeadAdminRepository } from "./modules/leads/leads.admin.js";
import {
  applicantApplicationDto,
  applicantPlacementDto,
} from "./modules/internships/internships.dto.js";
import { createInternshipsRouter } from "./modules/internships/internships.routes.js";
import { createExtrasService } from "./modules/internships/internships.extras.service.js";
import type { ExtrasRepositories } from "./modules/internships/internships.extras.types.js";
import { createInternshipService } from "./modules/internships/internships.service.js";
import type {
  ApplicationRepository,
  PlacementRepository,
  PostingRepository,
} from "./modules/internships/internships.repository.js";
import { createFeedbackRouter } from "./modules/feedback/feedback.routes.js";
import { createFeedbackService } from "./modules/feedback/feedback.service.js";
import type { FeedbackRepository } from "./modules/feedback/feedback.types.js";
import { createPilotRouter } from "./modules/pilot/pilot.routes.js";
import { createPilotService } from "./modules/pilot/pilot.service.js";
import type { PilotInviteRepository } from "./modules/pilot/pilot.types.js";
import { createReadoutService } from "./modules/pilot/readout.service.js";
import type { ObjectStore } from "./core/storage/objectStore.js";
import { createYoutubeResolver } from "./modules/media/youtube.resolve.js";
import type { YoutubeResolver } from "./modules/media/youtube.resolve.js";
import { createReferralsRouter } from "./modules/referrals/referrals.routes.js";
import { createReferralService } from "./modules/referrals/referrals.service.js";
import type { ReferralRepository } from "./modules/referrals/referrals.repository.js";
import type { SettingsRepository } from "./modules/settings/settings.js";
import { createUsersRouter } from "./modules/users/users.routes.js";
import type { UserRepository } from "./modules/users/users.repository.js";

export interface AppDeps {
  env: Env;
  logger: Logger;
  leadRepository: LeadRepository;
  users: UserRepository;
  sessions: SessionRepository;
  authTokens: AuthTokenRepository;
  audit: AuditLog;
  catalogue: CatalogueRepository;
  enrolments: EnrolmentRepository;
  progress: ProgressRepository;
  catalogueAdmin: CatalogueAdminRepository;
  /** Graded work, certificates and instructor agreements (Sprint 8). */
  quizAttempts: QuizAttemptRepository;
  submissions: SubmissionRepository;
  certificates: CertificateRepository;
  instructorAgreements: InstructorAgreementRepository;
  leadAdmin: LeadAdminRepository;
  referrals: ReferralRepository;
  /** Sign-in providers (Google, GitHub...) that are switched on, and where linked accounts are stored. */
  oauthProviders: Map<ProviderId, ProviderAdapter>;
  oauthIdentities: OAuthIdentityRepository;
  avatars: AvatarRepository;
  internshipExtras: ExtrasRepositories;
  internshipPostings: PostingRepository;
  internshipApplications: ApplicationRepository;
  internshipPlacements: PlacementRepository;
  entitlements: EntitlementRepository;
  unlockCodes: UnlockCodeRepository;
  settings: SettingsRepository;
  pilotInvites: PilotInviteRepository;
  feedback: FeedbackRepository;
  /** Clients, projects, case studies and group training (Sprint 9). */
  delivery: DeliveryRepositories;
  mailer: Mailer;
  /** Private media bucket. Without it lesson videos cannot be uploaded (YouTube links still work). */
  objectStore?: ObjectStore | undefined;
  /** Reads details of pasted YouTube links. Defaults to the live resolver. */
  youtube?: YoutubeResolver | undefined;
  /** Counters shared between instances. In memory when absent. */
  rateStore?: RateStore;
  /** Overrides the Turnstile check built from TURNSTILE_SECRET_KEY (tests). */
  humanCheck?: HumanCheck | undefined;
  hasher: PasswordHasher;
  breach: BreachChecker;
  now?: () => Date;
  isDbReady: () => boolean;
}

/**
 * Builds the Express app from explicit dependencies (no globals), so tests can run the real
 * middleware stack against fakes. Order matters and is part of the security design:
 *
 *  1. request id, structured logging
 *  2. security headers, CORS, no-store
 *  3. health endpoints (before rate limiting, so orchestrator probes are never throttled)
 *  4. global rate limit, then origin check (CSRF defence in depth)
 *  5. content-type check, size-limited JSON parser, unsafe-key rejection
 *  6. routes, then 404 and the central error handler
 */
export function createApp(deps: AppDeps): Express {
  const { env, logger, leadRepository, isDbReady } = deps;
  const app = express();
  const now = deps.now ?? ((): Date => new Date());
  const rateStore = deps.rateStore ?? createMemoryRateStore(now);
  // Only keys the hashes of addresses in the counter store.
  const rateSecret = env.TOTP_ENCRYPTION_KEY ?? "dev-only-insecure-totp-key-change-me!";
  const sharedLimiter = (name: string, windowMs: number, limit: number) =>
    createLimiter({ windowMs, limit, shared: { store: rateStore, name, secret: rateSecret } });
  /** Mail that anyone can trigger for any address: capped per address, whoever asks. */
  const mailBudget = async (purpose: string, email: string): Promise<boolean> => {
    const key = hashKey(rateSecret, `mail-${purpose}`, email.trim().toLowerCase());
    return (await rateStore.hit(key, 60 * 60_000)).hits <= 3;
  };

  const humanCheck =
    deps.humanCheck ??
    (env.TURNSTILE_SECRET_KEY === undefined
      ? undefined
      : createTurnstileCheck(env.TURNSTILE_SECRET_KEY, (problem) =>
          logger.error({ problem }, "Turnstile cannot verify requests"),
        ));
  if (humanCheck === undefined && env.NODE_ENV === "production") {
    logger.warn("TURNSTILE_SECRET_KEY is not set: public forms have no human check");
  }

  app.disable("x-powered-by");
  app.set("trust proxy", env.TRUST_PROXY);
  app.set("query parser", "simple"); // no nested objects in query strings (Express 5 default, made explicit)
  app.set("etag", false);

  app.use(requestId);
  app.use(
    pinoHttp({
      logger,
      // pino-http serialises errors itself, so it needs the same safe serialiser as the logger.
      wrapSerializers: false,
      genReqId: (_req, res) => String(res.getHeader("X-Request-Id")),
      autoLogging: { ignore: (req) => req.url === "/api/v1/health" || req.url === "/api/v1/ready" },
      customLogLevel: (_req, res, err) => {
        if (err !== undefined || res.statusCode >= 500) return "error";
        if (res.statusCode >= 400) return "warn";
        return "info";
      },
      // Log method and path only: never the query string, headers or body.
      serializers: {
        req: (req: { id?: unknown; method?: string; url?: string }) => ({
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        }),
        res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
        err: safeError,
      },
    }),
  );

  const monitor = createMonitor({
    audit: deps.audit,
    store: rateStore,
    logger,
    mailer: deps.mailer,
    alertEmail: env.ALERT_EMAIL,
    now,
  });
  app.use((_req, res, next) => {
    res.on("finish", () => {
      // 503 is how closed sign-ups and a database that is starting answer; those are not faults.
      if (res.statusCode >= 500 && res.statusCode !== 503) {
        monitor.serverError().catch((err: unknown) => logger.warn({ err }, "alert failed"));
      }
    });
    next();
  });

  app.use(securityHeaders(env));
  app.use(corsPolicy(env.CORS_ORIGINS));
  app.use(noStore);

  app.use("/api/v1", createHealthRouter({ isDbReady }));

  // Browser CSP reports: own parser, own tight limit, before the general guards (see csp.routes.ts).
  app.use(
    "/api/v1/csp-report",
    createCspRouter({
      logger,
      limiter: createLimiter({ windowMs: 60_000, limit: env.RATE_LIMIT_CSP_REPORTS_PER_MINUTE }),
    }),
  );

  app.use(createLimiter({ windowMs: 60_000, limit: env.RATE_LIMIT_GENERAL_PER_MINUTE }));
  app.use(originGuard(env.CORS_ORIGINS));
  // Every body is JSON except a profile photo upload, whose body is the image itself (see avatar.routes.ts).
  // Same for a proposal or agreement upload by staff (see projects.upload.routes.ts).
  app.use((req, res, next) =>
    req.method === "PUT" &&
    (req.path === "/api/v1/users/me/avatar" || req.path.startsWith("/api/v1/admin/project-files/"))
      ? next()
      : requireJson(req, res, next),
  );
  app.use(express.json({ limit: `${env.BODY_LIMIT_KB}kb`, strict: true }));
  app.use(rejectUnsafeKeys);

  const leadService = createLeadService({
    repository: leadRepository,
    retentionDays: env.LEAD_RETENTION_DAYS,
  });
  app.use(
    "/api/v1/leads",
    createLeadsRouter({
      service: leadService,
      humanCheck,
      limiter: sharedLimiter("leads", 60 * 60_000, env.RATE_LIMIT_LEADS_PER_HOUR),
    }),
  );

  const production = env.NODE_ENV === "production";
  // `__Host-` cookies must be Secure, so the prefix is used only where HTTPS is guaranteed.
  const cookie = { name: production ? "__Host-mdl_sid" : "mdl_sid", secure: production };
  const access = createAccessService({
    entitlements: deps.entitlements,
    unlockCodes: deps.unlockCodes,
    enrolments: deps.enrolments,
    catalogue: deps.catalogue,
    audit: deps.audit,
    now,
  });
  const referralService = createReferralService({
    referrals: deps.referrals,
    users: deps.users,
    settings: deps.settings,
    access,
    audit: deps.audit,
    now,
  });
  const pilot = createPilotService({
    invites: deps.pilotInvites,
    settings: deps.settings,
    audit: deps.audit,
    mailer: deps.mailer,
    now,
  });
  const feedbackService = createFeedbackService({
    feedback: deps.feedback,
    audit: deps.audit,
    now,
  });
  const secretBox = createSecretBox(
    env.TOTP_ENCRYPTION_KEY ?? "dev-only-insecure-totp-key-change-me!",
    env.TOTP_ENCRYPTION_KEY_PREVIOUS,
  );
  const auth = createAuthService({
    secretBox,
    hooks: {
      registered: (user, code, ctx) => referralService.onRegistered(user, code, ctx),
      activated: (userId) => referralService.onActivated(userId),
      admit: (inviteCode) => pilot.admit(inviteCode),
    },
    users: deps.users,
    sessions: deps.sessions,
    tokens: deps.authTokens,
    audit: deps.audit,
    mailer: deps.mailer,
    hasher: deps.hasher,
    breach: deps.breach,
    mailBudget,
    ...(deps.now === undefined ? {} : { now: deps.now }),
  });
  const account = createAccountService({
    users: deps.users,
    sessions: deps.sessions,
    audit: deps.audit,
    mailer: deps.mailer,
    hasher: deps.hasher,
    breach: deps.breach,
    auth,
    secretBox,
    ...(deps.now === undefined ? {} : { now: deps.now }),
  });
  const sensitiveLimiter = sharedLimiter("sensitive", 15 * 60_000, env.RATE_LIMIT_AUTH_PER_15MIN);
  const registrationOpen = async (): Promise<boolean> =>
    (await deps.settings.get()).settings.registration.open;
  const oauth = createOAuthService({
    providers: deps.oauthProviders,
    identities: deps.oauthIdentities,
    users: deps.users,
    auth,
    audit: deps.audit,
    mailer: deps.mailer,
    sealer: createSealer(
      stateKey(env),
      deps.now === undefined ? undefined : () => deps.now?.().getTime() ?? Date.now(),
    ),
    apiPublicUrl: apiPublicUrl(env),
    ...(deps.now === undefined ? {} : { now: deps.now }),
  });
  // Mounted before the email routes so "/auth/oauth/..." is never read as something else.
  app.use(
    "/api/v1/auth/oauth",
    createOAuthRouter({
      auth,
      oauth,
      cookie,
      webBaseUrl: env.WEB_BASE_URL,
      production,
      limiter: sharedLimiter("oauth", 15 * 60_000, env.RATE_LIMIT_AUTH_PER_15MIN * 3),
      registrationOpen,
      pilotPrecheck: (code) => pilot.precheck(code),
      now,
    }),
  );
  app.use(
    "/api/v1/auth",
    createAuthRouter({
      auth,
      account,
      cookie,
      humanCheck,
      limiter: sharedLimiter("auth", 15 * 60_000, env.RATE_LIMIT_AUTH_PER_15MIN),
      emailCodeLimiter: sharedLimiter("mfa-email", 15 * 60_000, 5),
      registrationOpen,
      pilotPrecheck: (code) => pilot.precheck(code),
    }),
  );
  app.use(
    "/api/v1/pilot",
    createPilotRouter({
      pilot,
      checkLimiter: sharedLimiter("pilot-check", 15 * 60_000, 30),
    }),
  );
  app.use(
    "/api/v1/feedback",
    createFeedbackRouter({
      auth,
      cookie,
      feedback: feedbackService,
      limiter: sharedLimiter("feedback", 60 * 60_000, 10),
    }),
  );
  app.use(
    "/api/v1",
    createReferralsRouter({
      auth,
      cookie,
      referrals: referralService,
      access,
      settings: deps.settings,
      visitLimiter: sharedLimiter("referral-visit", 60_000, 60),
      redeemLimiter: sharedLimiter("redeem", 15 * 60_000, 10),
    }),
  );
  const internshipExtras = createExtrasService({
    postings: deps.internshipPostings,
    applications: deps.internshipApplications,
    placements: deps.internshipPlacements,
    users: deps.users,
    extras: deps.internshipExtras,
    audit: deps.audit,
    mailer: deps.mailer,
    maxOpenApplications: env.INTERNSHIP_MAX_OPEN_APPLICATIONS,
    now,
  });
  const internships = createInternshipService({
    postings: deps.internshipPostings,
    applications: deps.internshipApplications,
    placements: deps.internshipPlacements,
    users: deps.users,
    audit: deps.audit,
    mailer: deps.mailer,
    perSupervisor: env.INTERNSHIP_MAX_PER_SUPERVISOR,
    profiles: deps.internshipExtras.profiles,
    drafts: deps.internshipExtras.drafts,
    maxOpenApplications: env.INTERNSHIP_MAX_OPEN_APPLICATIONS,
    // When a posting first goes live, people whose alert matches it are emailed.
    onPublished: async (posting) => {
      await internshipExtras.notifyAlerts(posting);
    },
    now,
  });
  app.use(
    "/api/v1",
    createInternshipsRouter({
      auth,
      cookie,
      internships,
      extras: internshipExtras,
      applyLimiter: sharedLimiter("apply", 60 * 60_000, 10),
      writeLimiter: createLimiter({ windowMs: 60_000, limit: env.RATE_LIMIT_LEARNING_PER_MINUTE }),
    }),
  );
  const courses = createCoursesService({
    catalogue: deps.catalogue,
    enrolments: deps.enrolments,
    progress: deps.progress,
    attempts: deps.quizAttempts,
    submissions: deps.submissions,
    audit: deps.audit,
    resolveAccess: (userId, courseId) => access.resolve(userId, courseId),
    ...(deps.objectStore === undefined ? {} : { videoStore: deps.objectStore }),
    ...(deps.now === undefined ? {} : { now: deps.now }),
  });
  const assessments = createAssessmentsService({
    courses,
    catalogue: deps.catalogue,
    catalogueAdmin: deps.catalogueAdmin,
    attempts: deps.quizAttempts,
    submissions: deps.submissions,
    users: deps.users,
    audit: deps.audit,
    now,
  });
  const certificates = createCertificatesService({
    certificates: deps.certificates,
    catalogue: deps.catalogue,
    enrolments: deps.enrolments,
    users: deps.users,
    audit: deps.audit,
    now,
  });
  const strictLimiter = sharedLimiter("staff-strict", 15 * 60_000, 20);
  const delivery = deps.delivery;
  const documentMaxBytes = env.PROJECT_DOCUMENT_MAX_MB * 1_048_576;
  const projectService = createProjectService({
    clients: delivery.clients,
    projects: delivery.projects,
    documents: delivery.projectDocuments,
    reviews: delivery.reviewRequests,
    caseStudies: delivery.caseStudies,
    leads: deps.leadAdmin,
    users: deps.users,
    mailer: deps.mailer,
    audit: deps.audit,
    store: deps.objectStore,
    config: {
      documentMaxBytes,
      reviewReminderDays: env.PROJECT_REVIEW_REMINDER_DAYS,
      reviewLinkDays: env.PROJECT_REVIEW_LINK_DAYS,
    },
    now,
  });
  const caseStudyService = createCaseStudyService({ caseStudies: delivery.caseStudies, now });
  const partnerService = createPartnerService({
    partners: delivery.partners,
    leads: deps.leadAdmin,
    now,
  });
  const impactService = createImpactService({
    entries: delivery.impactEntries,
    projects: delivery.projects,
    enrolments: deps.enrolments,
    certificates: deps.certificates,
    applications: deps.internshipApplications,
    placements: deps.internshipPlacements,
    partners: delivery.partners,
    now,
  });
  const organisationService = createOrganisationService({
    organisations: delivery.organisations,
    members: delivery.members,
    users: deps.users,
    mailer: deps.mailer,
    audit: deps.audit,
    access,
    entitlements: deps.entitlements,
    catalogue: deps.catalogue,
    enrolments: deps.enrolments,
    quizAttempts: deps.quizAttempts,
    certificates: deps.certificates,
    inviteDays: 14,
    now,
  });
  // The upload must be mounted before the admin router, and its body is the file, not JSON.
  app.use(
    "/api/v1/admin/project-files",
    createProjectUploadRouter({
      admin: { auth, cookie, now },
      projects: projectService,
      audit: deps.audit,
      maxBytes: documentMaxBytes,
      limiter: sharedLimiter("project-upload", 15 * 60_000, 60),
    }),
  );
  app.use(
    "/api/v1/admin",
    createAdminRouter({
      auth,
      cookie,
      users: deps.users,
      sessions: deps.sessions,
      audit: deps.audit,
      catalogue: deps.catalogue,
      catalogueAdmin: deps.catalogueAdmin,
      enrolments: deps.enrolments,
      progress: deps.progress,
      assessments,
      agreements: deps.instructorAgreements,
      certificates,
      leads: deps.leadAdmin,
      referrals: deps.referrals,
      referralService,
      internships,
      access,
      entitlements: deps.entitlements,
      unlockCodes: deps.unlockCodes,
      settings: deps.settings,
      pilot,
      feedback: deps.feedback,
      feedbackService,
      projects: projectService,
      caseStudies: caseStudyService,
      organisations: organisationService,
      partners: partnerService,
      impact: impactService,
      mailer: deps.mailer,
      readout: createReadoutService({
        users: deps.users,
        referrals: deps.referrals,
        enrolments: deps.enrolments,
        progress: deps.progress,
        catalogueAdmin: deps.catalogueAdmin,
        settings: deps.settings,
        feedback: deps.feedback,
        now,
      }),
      secretBox,
      youtube:
        deps.youtube ??
        createYoutubeResolver({
          apiKey: env.YOUTUBE_API_KEY,
          onApiProblem: (problem) =>
            logger.warn({ problem }, "YouTube API key refused: reading public pages instead"),
        }),
      store: deps.objectStore,
      uploadMaxBytes: env.VIDEO_UPLOAD_MAX_MB * 1_048_576,
      strictLimiter,
      now,
    }),
  );
  app.use("/api/v1/case-studies", createCaseStudiesRouter(caseStudyService));
  app.use("/api/v1/partners", createPartnersRouter(partnerService));
  app.use(
    "/api/v1/reviews",
    createReviewRouter({
      projects: projectService,
      limiter: sharedLimiter("project-review", 15 * 60_000, 30),
    }),
  );
  app.use(
    "/api/v1/organisations",
    createOrganisationsRouter({
      auth,
      cookie,
      organisations: organisationService,
      limiter: createLimiter({ windowMs: 60_000, limit: env.RATE_LIMIT_LEARNING_PER_MINUTE }),
      inviteLimiter: sharedLimiter("organisation-invite", 15 * 60_000, 30),
      now,
    }),
  );
  app.use(
    "/api/v1",
    createCoursesRouter({
      auth,
      courses,
      assessments,
      cookie,
      writeLimiter: createLimiter({ windowMs: 60_000, limit: env.RATE_LIMIT_LEARNING_PER_MINUTE }),
      submitLimiter: sharedLimiter("quiz-submit", 60_000, 20),
    }),
  );
  app.use(
    "/api/v1",
    createCertificatesRouter({
      auth,
      certificates,
      cookie,
      writeLimiter: createLimiter({ windowMs: 60_000, limit: env.RATE_LIMIT_LEARNING_PER_MINUTE }),
      verifyLimiter: sharedLimiter("certificate-verify", 60_000, 60),
    }),
  );
  // The photo upload must be mounted before the users router, whose own routes would otherwise answer first.
  app.use(
    "/api/v1/users/me/avatar",
    createAvatarRouter({
      auth,
      users: deps.users,
      avatars: deps.avatars,
      audit: deps.audit,
      cookie,
      limiter: sharedLimiter("avatar", 15 * 60_000, 30),
      now,
    }),
  );
  app.use(
    "/api/v1/profiles",
    createProfilesRouter({
      auth,
      users: deps.users,
      sessions: deps.sessions,
      avatars: deps.avatars,
      cookie,
      searchLimiter: createLimiter({ windowMs: 60_000, limit: 30 }),
      now,
    }),
  );
  app.use(
    "/api/v1/users",
    createUsersRouter({
      auth,
      account,
      sensitiveLimiter,
      purgeGraceDays: env.ACCOUNT_PURGE_GRACE_DAYS,
      revokeSignInMethods: async (userId) => {
        await deps.oauthIdentities.removeAllForUser(userId);
      },
      users: deps.users,
      sessions: deps.sessions,
      audit: deps.audit,
      hasher: deps.hasher,
      cookie,
      exportLearning: async (userId) => ({
        ...(await courses.exportLearning(userId)),
        certificates: await certificates.exportFor(userId),
      }),
      exportInternshipExtras: async (userId) => {
        const e = deps.internshipExtras;
        const [profile, saved, alert, drafts] = await Promise.all([
          e.profiles.get(userId),
          e.saves.listByUser(userId),
          e.alerts.get(userId),
          e.drafts.listByUser(userId),
        ]);
        return {
          profile,
          savedInternshipIds: saved.map((s) => s.postingId),
          alert,
          unsentDrafts: drafts.map((d) => ({
            postingId: d.postingId,
            statement: d.statement,
            updatedAt: d.updatedAt,
          })),
        };
      },
      exportSignInMethods: async (userId) =>
        (await oauth.list(userId)).identities.map((i) => ({
          provider: i.provider,
          email: i.email,
          connectedAt: i.createdAt.toISOString(),
        })),
      exportFeedback: (userId) => deps.feedback.listForUser(userId),
      exportOrganisations: (userId) => organisationService.exportForUser(userId),
      exportInternships: async (userId) => {
        const [apps, placed] = await Promise.all([
          internships.myApplications(userId),
          internships.myPlacements(userId),
        ]);
        // The applicant's own view: reviewer notes and scores are staff-only and never exported.
        return {
          applications: apps.map((r) => applicantApplicationDto(r.application, r.posting)),
          placements: placed.map((r) =>
            applicantPlacementDto(r.placement, r.posting, r.supervisor),
          ),
        };
      },
      ...(deps.now === undefined ? {} : { now: deps.now }),
    }),
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
