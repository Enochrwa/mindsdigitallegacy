import type { CatalogueAdminRepository } from "../courses/courses.admin.js";
import type { EnrolmentRepository, ProgressRepository } from "../courses/courses.repository.js";
import type { FeedbackRepository } from "../feedback/feedback.types.js";
import type { ReferralRepository } from "../referrals/referrals.repository.js";
import type { SettingsRepository } from "../settings/settings.js";
import type { UserRepository } from "../users/users.repository.js";
import { buildReadout } from "./readout.js";
import type { Readout } from "./readout.js";

export interface ReadoutDeps {
  users: UserRepository;
  referrals: ReferralRepository;
  enrolments: EnrolmentRepository;
  progress: ProgressRepository;
  catalogueAdmin: CatalogueAdminRepository;
  settings: SettingsRepository;
  feedback: FeedbackRepository;
  now: () => Date;
}

/** More events than this in one period means the pilot has become a launch; use a proper analytics store. */
export const MAX_EVENTS = 50_000;
const DAY = 24 * 60 * 60 * 1000;

/** Gathers the numbers from the repositories and hands them to the pure readout. */
export function createReadoutService(deps: ReadoutDeps): (days: number) => Promise<Readout> {
  return async (days) => {
    const now = deps.now();
    const since = new Date(now.getTime() - days * DAY);
    const [counts, events, codesByVariant, stored, stats, started, courses, feedback] =
      await Promise.all([
        deps.users.countAll(),
        deps.referrals.listEvents(since, MAX_EVENTS),
        deps.referrals.countCodesByVariant(),
        deps.settings.get(),
        deps.enrolments.statsByCourse(),
        deps.progress.startedByCourse(),
        deps.catalogueAdmin.listCourses({ page: 1, pageSize: 100 }),
        deps.feedback.summary(since),
      ]);
    return buildReadout({
      now,
      days,
      accounts: { registered: counts.total, verified: counts.verified },
      events,
      codesByVariant,
      platformThreshold: stored.settings.referral.threshold,
      courses: courses.items.map((c) => {
        const s = stats[c.id] ?? { active: 0, completed: 0, withdrawn: 0, locked: 0 };
        return {
          slug: c.slug,
          title: c.title,
          active: s.active,
          completed: s.completed,
          locked: s.locked,
          started: started[c.id] ?? 0,
        };
      }),
      feedback,
    });
  };
}
