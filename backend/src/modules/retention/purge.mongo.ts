import type { AvatarRepository } from "../users/avatar.js";
import { AvatarModel, createMongoAvatars } from "../users/avatar.mongo.js";
import { Types, trusted } from "mongoose";
import { EntitlementModel, RedemptionModel } from "../access/access.model.js";
import { AuthTokenModel } from "../auth/authTokens.js";
import { createMongoFeedbackRepository } from "../feedback/feedback.mongo.js";
import { createMongoPilotInviteRepository } from "../pilot/pilot.mongo.js";
import { createMongoExtras } from "../internships/internships.extras.mongo.js";
import { OAuthIdentityModel } from "../oauth/oauth.model.js";
import { ApplicationModel, PlacementModel } from "../internships/internships.model.js";
import { QuizAttemptModel, SubmissionModel } from "../assessments/assessments.model.js";
import { createMongoMembershipRepository } from "../organisations/organisations.mongo.js";
import { CertificateModel } from "../certificates/certificates.model.js";
import { AgreementModel } from "../instructors/instructors.model.js";
import { EnrolmentModel, ProgressModel } from "../courses/courses.model.js";
import {
  ReferralCodeModel,
  ReferralEventModel,
  ReferralModel,
} from "../referrals/referrals.model.js";
import { SessionModel } from "../sessions/sessions.model.js";
import { UserModel } from "../users/users.model.js";
import type { PurgeCounts, PurgeStore } from "./purge.js";

/**
 * What happens to each collection when an account is purged (keep in step with docs/07-data-model.md):
 *
 *  - quiz attempts, assignment submissions, certificates and instructor agreements (Sprint 8): deleted. A deleted
 *    certificate then answers the public verification page exactly like an unknown id.
 *  - internship applications and placements (the person's own, including reviewer notes about them), sessions, auth tokens, enrolments, lesson progress, entitlements, code redemptions, the user's
 *    own referral code and the referral row where they were the invitee: deleted.
 *  - referral events: the funnel log stays for statistics, but the person's id is removed.
 *  - referral rows where they were the referrer: kept (they hold the invitee's data, not theirs); the
 *    referrer id is an opaque id that no longer resolves to anyone.
 *  - feedback messages: deleted. Pilot invitations: kept as "used" (the cohort count) but the account link is removed.
 *  - organisation memberships (Sprint 9): deleted, including the person's sharing choice. Invitations nobody has
 *    answered are not tied to an account and expire on their own. Staff ids on projects, case studies and
 *    organisations are opaque ids that no longer resolve to anyone. Clients are businesses we worked for, not
 *    accounts, and are not touched here (docs/07-data-model.md has their retention rule).
 *  - audit events: kept as the security record; they hold ids, never emails.
 *  - the user row: deleted last.
 */
export function createMongoPurgeStore(
  avatars: AvatarRepository = createMongoAvatars(),
): PurgeStore {
  return {
    async findDeletedBefore(cutoff, limit) {
      const docs = await UserModel.find({ deletedAt: trusted({ $lte: cutoff }) })
        .sort({ deletedAt: 1 })
        .limit(limit)
        .select({ _id: 1 })
        .lean();
      return docs.map((d) => String(d._id));
    },

    async purgeUser(userId) {
      // Guard: only ever purge a row that really is soft-deleted, even if called with a wrong id.
      const target = await UserModel.findOne({
        _id: userId,
        deletedAt: trusted({ $exists: true }),
      })
        .select({ _id: 1 })
        .lean();
      if (target === null) return {};

      const id = new Types.ObjectId(userId);
      const counts: PurgeCounts = {};

      // Through the repository, so the photo also leaves object storage. A failure keeps the user for a retry.
      const photos = await AvatarModel.countDocuments({ userId });
      await avatars.remove(userId);
      counts["profileImages"] = photos;
      counts["sessions"] = (await SessionModel.deleteMany({ userId: id })).deletedCount;
      counts["authTokens"] = (await AuthTokenModel.deleteMany({ userId: id })).deletedCount;
      counts["enrolments"] = (await EnrolmentModel.deleteMany({ userId: id })).deletedCount;
      counts["lessonProgress"] = (await ProgressModel.deleteMany({ userId: id })).deletedCount;
      counts["quizAttempts"] = (await QuizAttemptModel.deleteMany({ userId: id })).deletedCount;
      counts["assignmentSubmissions"] = (
        await SubmissionModel.deleteMany({ userId: id })
      ).deletedCount;
      counts["certificates"] = (await CertificateModel.deleteMany({ userId: id })).deletedCount;
      counts["instructorAgreements"] = (
        await AgreementModel.deleteMany({ userId: id })
      ).deletedCount;
      counts["entitlements"] = (await EntitlementModel.deleteMany({ userId: id })).deletedCount;
      counts["codeRedemptions"] = (await RedemptionModel.deleteMany({ userId: id })).deletedCount;
      counts["internshipApplications"] = (
        await ApplicationModel.deleteMany({ userId: id })
      ).deletedCount;
      counts["internshipPlacements"] = (
        await PlacementModel.deleteMany({ userId: id })
      ).deletedCount;
      for (const [name, n] of Object.entries(await createMongoExtras().removeAllForUser(userId))) {
        counts[`internship_${name}`] = n;
      }
      counts["signInIdentities"] = (
        await OAuthIdentityModel.deleteMany({ userId: id })
      ).deletedCount;
      counts["referralCodes"] = (await ReferralCodeModel.deleteMany({ userId: id })).deletedCount;
      counts["referralsAsInvitee"] = (
        await ReferralModel.deleteMany({ inviteeId: id })
      ).deletedCount;
      counts["referralEventsAnonymised"] =
        (await ReferralEventModel.updateMany({ inviteeId: id }, { $unset: { inviteeId: 1 } }))
          .modifiedCount +
        (await ReferralEventModel.updateMany({ referrerId: id }, { $unset: { referrerId: 1 } }))
          .modifiedCount;

      // Feedback is the person's own words: deleted. A used pilot invitation keeps its place in the cohort
      // count but forgets which account used it.
      counts["feedback"] = await createMongoFeedbackRepository().removeForUser(userId);
      counts["pilotInvitesForgotten"] = await createMongoPilotInviteRepository().forgetUser(userId);
      counts["organisationMemberships"] =
        await createMongoMembershipRepository().forgetUser(userId);

      // Last: if anything above threw, the soft-deleted row remains and the next run finishes the job.
      counts["users"] = (await UserModel.deleteOne({ _id: id })).deletedCount;
      return counts;
    },
  };
}
