import { createApp } from "./app.js";
import { ConfigError, loadEnv } from "./config/env.js";
import { createLogger } from "./core/logger.js";
import { closeDb, connectDb, isDbReady } from "./db/connect.js";
import {
  createMongoCatalogueRepository,
  createMongoEnrolmentRepository,
  createMongoProgressRepository,
} from "./modules/courses/courses.mongo.js";
import {
  createMongoQuizAttemptRepository,
  createMongoSubmissionRepository,
} from "./modules/assessments/assessments.mongo.js";
import { createMongoCertificateRepository } from "./modules/certificates/certificates.mongo.js";
import { createMongoAgreementRepository } from "./modules/instructors/instructors.mongo.js";
import { createMongoCatalogueAdminRepository } from "./modules/courses/courses.admin.js";
import { createMongoLeadAdminRepository } from "./modules/leads/leads.admin.js";
import { createMongoReferralRepository } from "./modules/referrals/referrals.mongo.js";
import {
  createMongoEntitlementRepository,
  createMongoUnlockCodeRepository,
} from "./modules/access/access.mongo.js";
import { createMongoFeedbackRepository } from "./modules/feedback/feedback.mongo.js";
import { createMongoPilotInviteRepository } from "./modules/pilot/pilot.mongo.js";
import { createMongoSettingsRepository } from "./modules/settings/settings.mongo.js";
import { createMongoLeadRepository } from "./modules/leads/leads.repository.js";
import { objectStoreFrom } from "./core/storage/fromEnv.js";
import { createPasswordHasher } from "./core/security/password.js";
import { createMongoRateStore } from "./core/security/rateStore.mongo.js";
import { createMemoryRateStore } from "./core/security/rateStore.js";
import { createMonitor } from "./modules/ops/alerts.js";
import { createMongoAuditLog } from "./modules/audit/audit.js";
import { createMongoAuthTokenRepository } from "./modules/auth/authTokens.mongo.js";
import { createHibpChecker, noBreachCheck } from "./core/security/breach.js";
import { createHttpMailer } from "./modules/auth/mailer.http.js";
import { createLogMailer } from "./modules/auth/mailer.js";
import { createMongoSessionRepository } from "./modules/sessions/sessions.mongo.js";
import { createMongoUserRepository } from "./modules/users/users.mongo.js";
import {
  createMongoApplicationRepository,
  createMongoPlacementRepository,
  createMongoPostingRepository,
} from "./modules/internships/internships.mongo.js";
import { createMongoOAuthIdentityRepository } from "./modules/oauth/oauth.mongo.js";
import { createMongoAvatars } from "./modules/users/avatar.mongo.js";
import { oauthSettings, oauthStartupReport } from "./modules/oauth/oauth.config.js";
import { createProviders } from "./modules/oauth/providers.js";
import { createMongoExtras } from "./modules/internships/internships.extras.mongo.js";
import { createMongoDelivery } from "./modules/delivery/delivery.mongo.js";
import { createProjectService } from "./modules/projects/projects.service.js";
import { createExtrasService } from "./modules/internships/internships.extras.service.js";
import { createPurgeService, schedule } from "./modules/retention/purge.js";
import { createMongoPurgeStore } from "./modules/retention/purge.mongo.js";

const SHUTDOWN_GRACE_MS = 10_000;

async function main(): Promise<void> {
  const env = loadEnv();
  const logger = createLogger(env);

  const oauthProviders = createProviders(oauthSettings(env));
  // Print the exact callback address each provider must be given, and warn about a setup that cannot work.
  const oauthReport = oauthStartupReport(env, [...oauthProviders.keys()]);
  for (const r of oauthReport.redirects) {
    logger.info(
      { provider: r.provider, redirectUri: r.redirectUri },
      "sign-in provider enabled: this exact redirect address must be registered in its console",
    );
  }
  for (const warning of oauthReport.warnings) logger.warn(warning);

  if (env.MONGODB_URI === undefined) {
    logger.warn("MONGODB_URI is not set; running without a database (/ready will report 503)");
  } else {
    await connectDb(env.MONGODB_URI);
    logger.info("database connected");
  }

  const store = objectStoreFrom(env);
  logger.info({ media: store === undefined ? "mongodb" : "r2" }, "media storage");
  const avatars = createMongoAvatars({
    store,
    onOrphan: (objectKey, err) => logger.warn({ err, objectKey }, "old photo was not deleted"),
  });

  const audit = createMongoAuditLog();
  const purge = createPurgeService({
    store: createMongoPurgeStore(avatars),
    audit,
    logger,
    graceDays: env.ACCOUNT_PURGE_GRACE_DAYS,
  });
  // With no database there is nothing to purge. Set ACCOUNT_PURGE_INTERVAL_MINUTES=0 to run from cron.
  const purgeTimer =
    env.MONGODB_URI !== undefined && env.ACCOUNT_PURGE_INTERVAL_MINUTES > 0
      ? schedule(() => purge.run(), env.ACCOUNT_PURGE_INTERVAL_MINUTES * 60_000, logger)
      : undefined;

  const mailer =
    env.EMAIL_PROVIDER === "log" || env.EMAIL_API_KEY === undefined || env.EMAIL_FROM === undefined
      ? createLogMailer(logger, env.WEB_BASE_URL, env.NODE_ENV === "production")
      : createHttpMailer(
          {
            provider: env.EMAIL_PROVIDER,
            apiKey: env.EMAIL_API_KEY,
            fromEmail: env.EMAIL_FROM,
            fromName: env.EMAIL_FROM_NAME,
            replyTo: env.EMAIL_REPLY_TO,
            webBaseUrl: env.WEB_BASE_URL,
          },
          logger,
        );

  // Housekeeping for internships: close postings past their deadline, remind people once about closing ones.
  const housekeeping = createExtrasService({
    postings: createMongoPostingRepository(),
    applications: createMongoApplicationRepository(),
    placements: createMongoPlacementRepository(),
    users: createMongoUserRepository(),
    extras: createMongoExtras(),
    audit,
    mailer,
    maxOpenApplications: env.INTERNSHIP_MAX_OPEN_APPLICATIONS,
  });
  const housekeepingTimer =
    env.MONGODB_URI !== undefined && env.INTERNSHIP_AUTOMATION_INTERVAL_MINUTES > 0
      ? schedule(
          () => housekeeping.runAutomation(),
          env.INTERNSHIP_AUTOMATION_INTERVAL_MINUTES * 60_000,
          logger,
        )
      : undefined;

  // Projects: remind the owner once, some days after handover, to ask the client how it went (Sprint 9, B6).
  const delivery = createMongoDelivery();
  const projectHousekeeping = createProjectService({
    clients: delivery.clients,
    projects: delivery.projects,
    documents: delivery.projectDocuments,
    reviews: delivery.reviewRequests,
    caseStudies: delivery.caseStudies,
    leads: createMongoLeadAdminRepository(),
    users: createMongoUserRepository(),
    mailer,
    audit,
    store,
    config: {
      documentMaxBytes: env.PROJECT_DOCUMENT_MAX_MB * 1_048_576,
      reviewReminderDays: env.PROJECT_REVIEW_REMINDER_DAYS,
      reviewLinkDays: env.PROJECT_REVIEW_LINK_DAYS,
    },
    now: () => new Date(),
  });
  const projectTimer =
    env.MONGODB_URI !== undefined && env.PROJECT_AUTOMATION_INTERVAL_MINUTES > 0
      ? schedule(
          () => projectHousekeeping.runReminders(),
          env.PROJECT_AUTOMATION_INTERVAL_MINUTES * 60_000,
          logger,
        )
      : undefined;

  // Without a database the limits stay in this process's memory.
  const rateStore =
    env.MONGODB_URI === undefined ? createMemoryRateStore() : createMongoRateStore();
  const monitor = createMonitor({
    audit,
    store: rateStore,
    logger,
    mailer,
    alertEmail: env.ALERT_EMAIL,
  });
  const monitorTimer =
    env.MONGODB_URI !== undefined
      ? schedule(() => monitor.checkAudit(), 5 * 60_000, logger)
      : undefined;

  const app = createApp({
    rateStore,
    env,
    logger,
    leadRepository: createMongoLeadRepository(),
    users: createMongoUserRepository(),
    sessions: createMongoSessionRepository(),
    authTokens: createMongoAuthTokenRepository(),
    audit,
    catalogue: createMongoCatalogueRepository(),
    catalogueAdmin: createMongoCatalogueAdminRepository(),
    quizAttempts: createMongoQuizAttemptRepository(),
    submissions: createMongoSubmissionRepository(),
    certificates: createMongoCertificateRepository(),
    instructorAgreements: createMongoAgreementRepository(),
    leadAdmin: createMongoLeadAdminRepository(),
    referrals: createMongoReferralRepository(),
    oauthProviders,
    oauthIdentities: createMongoOAuthIdentityRepository(),
    avatars,
    internshipExtras: createMongoExtras(),
    internshipPostings: createMongoPostingRepository(),
    internshipApplications: createMongoApplicationRepository(),
    internshipPlacements: createMongoPlacementRepository(),
    entitlements: createMongoEntitlementRepository(),
    unlockCodes: createMongoUnlockCodeRepository(),
    settings: createMongoSettingsRepository(),
    pilotInvites: createMongoPilotInviteRepository(),
    feedback: createMongoFeedbackRepository(),
    delivery,
    enrolments: createMongoEnrolmentRepository(),
    progress: createMongoProgressRepository(),
    mailer,
    objectStore: store,
    breach: env.PASSWORD_BREACH_CHECK ? createHibpChecker(logger) : noBreachCheck,
    hasher: createPasswordHasher(),
    isDbReady,
  });

  // Say plainly which mode this is, and warn about the one production setting that silently weakens security.
  const production = env.NODE_ENV === "production";
  logger.info({ mode: env.NODE_ENV, production }, "starting api");
  if (production && env.TRUST_PROXY === 0) {
    logger.warn(
      "TRUST_PROXY is 0 in production. Behind a proxy (Render, Vercel) every visitor will look like the same address, so rate limits and audit IPs will be wrong. Set TRUST_PROXY to the number of proxies in front of the API.",
    );
  }
  const server = app.listen(env.PORT, env.HOST, () => {
    logger.info({ host: env.HOST, port: env.PORT, nodeEnv: env.NODE_ENV }, "api listening");
  });

  // Slow-client and slowloris protection.
  server.headersTimeout = 15_000;
  server.requestTimeout = 30_000;
  server.keepAliveTimeout = 5_000;

  let shuttingDown = false;
  const shutdown = (signal: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "shutting down");
    purgeTimer?.stop();
    housekeepingTimer?.stop();
    projectTimer?.stop();
    monitorTimer?.stop();
    const force = setTimeout(() => {
      logger.error("forced shutdown after grace period");
      process.exit(1);
    }, SHUTDOWN_GRACE_MS);
    force.unref();
    server.close(() => {
      closeDb()
        .catch((err: unknown) => logger.error({ err }, "error closing database"))
        .finally(() => process.exit(0));
    });
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  // A process in an unknown state must not keep serving requests. Let the supervisor restart it.
  process.on("unhandledRejection", (reason) => {
    logger.fatal({ err: reason }, "unhandled rejection");
    process.exit(1);
  });
  process.on("uncaughtException", (err) => {
    logger.fatal({ err }, "uncaught exception");
    process.exit(1);
  });
}

main().catch((err: unknown) => {
  if (err instanceof ConfigError) {
    process.stderr.write(`${err.message}\n`);
  } else {
    process.stderr.write(`Failed to start: ${err instanceof Error ? err.message : "unknown"}\n`);
  }
  process.exit(1);
});
