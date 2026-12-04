import mongoose, { Types } from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EntitlementModel, RedemptionModel, UnlockCodeModel } from "./access/access.model.js";
import {
  createMongoEntitlementRepository,
  createMongoUnlockCodeRepository,
} from "./access/access.mongo.js";
import {
  CategoryModel,
  CourseModel,
  EnrolmentModel,
  LessonModel,
  ProgressModel,
  SectionModel,
} from "./courses/courses.model.js";
import {
  createMongoCatalogueRepository,
  createMongoEnrolmentRepository,
  createMongoProgressRepository,
} from "./courses/courses.mongo.js";
import {
  ReferralCodeModel,
  ReferralEventModel,
  ReferralModel,
} from "./referrals/referrals.model.js";
import { createMongoReferralRepository } from "./referrals/referrals.mongo.js";
import { SessionModel } from "./sessions/sessions.model.js";
import { createMongoSessionRepository } from "./sessions/sessions.mongo.js";

/**
 * Courses, enrolments, progress, unlocks, referrals and sessions against a real MongoDB. These cover what
 * in-memory doubles cannot: query operators under `sanitizeFilter`, unique indexes and atomic updates.
 */
const uri = process.env["MONGODB_TEST_URI"];
const id = (): string => new Types.ObjectId().toString();
const NOW = new Date("2026-12-04T10:00:00Z");
const at = (days: number): Date => new Date(NOW.getTime() + days * 86_400_000);

describe.skipIf(uri === undefined)("learning repositories (integration)", () => {
  beforeAll(async () => {
    mongoose.set("sanitizeFilter", true);
    await mongoose.connect(uri as string, { dbName: `mdl_learning_${String(Date.now())}` });
    await Promise.all(
      [
        CategoryModel,
        CourseModel,
        SectionModel,
        LessonModel,
        EnrolmentModel,
        ProgressModel,
        EntitlementModel,
        UnlockCodeModel,
        RedemptionModel,
        ReferralCodeModel,
        ReferralModel,
        ReferralEventModel,
        SessionModel,
      ].map((m) => m.syncIndexes()),
    );
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it("lists only visible, published course content", async () => {
    const catalogue = createMongoCatalogueRepository();
    const categoryId = new Types.ObjectId();
    await CategoryModel.collection.insertOne({
      _id: categoryId,
      slug: "basics",
      name: "Basics",
      description: "Start here",
      order: 1,
      visible: true,
    });
    const published = new Types.ObjectId();
    const draft = new Types.ObjectId();
    await CourseModel.collection.insertMany(
      [
        { _id: published, slug: "open-course", status: "published" },
        { _id: draft, slug: "draft-course", status: "draft" },
      ].map((c) => ({
        ...c,
        categoryId,
        title: c.slug,
        summary: "s",
        level: "beginner",
        language: "en",
        order: 1,
        audience: "all",
        unlockPolicy: { type: "open" },
        stats: { lessonCount: 0, requiredLessonCount: 0, totalDurationSec: 0 },
        contentVersion: 1,
      })),
    );

    expect((await catalogue.listPublishedCourses({})).map((c) => c.slug)).toEqual(["open-course"]);
    expect(await catalogue.listPublishedCourses({ categorySlug: "basics" })).toHaveLength(1);
    expect(await catalogue.listPublishedCourses({ categorySlug: "nope" })).toEqual([]);
    expect(await catalogue.findCourseBySlug("draft-course")).toBeNull();
    expect((await catalogue.findCourseBySlug("open-course"))?.id).toBe(published.toString());
    expect(await catalogue.findCoursesByIds([published.toString(), draft.toString()])).toHaveLength(
      2,
    );
    expect(await catalogue.findCategoriesByIds([categoryId.toString()])).toHaveLength(1);
  });

  it("enrols once under concurrency and brings a withdrawn enrolment back", async () => {
    const repo = createMongoEnrolmentRepository();
    const input = {
      userId: id(),
      courseId: id(),
      access: { state: "unlocked" as const, via: "open" as const },
      now: NOW,
    };
    const [a, b] = await Promise.all([repo.enrol(input), repo.enrol(input)]);
    expect(a.id).toBe(b.id);
    expect(await repo.listForUser(input.userId)).toHaveLength(1);

    await repo.withdraw(a.id, NOW);
    expect((await repo.find(input.userId, input.courseId))?.status).toBe("withdrawn");
    const back = await repo.enrol({ ...input, now: at(1) });
    expect(back).toMatchObject({ id: a.id, status: "active" });
    expect(back.withdrawnAt).toBeUndefined();

    await repo.setCompleted(a.id, at(2));
    expect((await repo.find(input.userId, input.courseId))?.status).toBe("completed");
    await repo.setCompleted(a.id, undefined);
    expect((await repo.find(input.userId, input.courseId))?.status).toBe("active");

    await repo.lock(a.id);
    const stats = await repo.statsByCourse();
    expect(stats[input.courseId]).toMatchObject({ active: 1, locked: 1 });
    await repo.unlock(a.id, "code", at(3));
    expect((await repo.find(input.userId, input.courseId))?.access).toMatchObject({
      state: "unlocked",
      via: "code",
    });
    expect((await repo.list({ courseId: input.courseId, page: 1, pageSize: 10 })).total).toBe(1);
    expect(await repo.enrolmentsByDay(at(-1))).toEqual([{ day: "2026-12-04", count: 1 }]);
  });

  it("keeps one progress row per lesson and the first completion time", async () => {
    const repo = createMongoProgressRepository();
    const key = { userId: id(), courseId: id(), lessonId: id() };
    const first = await repo.save({ ...key, now: NOW });
    expect(first.status).toBe("in_progress");
    await repo.save({ ...key, completed: true, now: at(1) });
    const again = await repo.save({ ...key, completed: true, now: at(2) });
    expect(again.completedAt).toEqual(at(1));
    expect(again.firstStartedAt).toEqual(NOW);
    const undone = await repo.save({ ...key, completed: false, now: at(3) });
    expect(undone).toMatchObject({ status: "in_progress" });
    expect(undone.completedAt).toBeUndefined();
    expect(await repo.listForCourse(key.userId, key.courseId)).toHaveLength(1);
  });

  it("grants an unlock once and can revoke it", async () => {
    const repo = createMongoEntitlementRepository();
    const input = {
      userId: id(),
      scope: { type: "all" as const },
      via: "referral" as const,
      grantedAt: NOW,
    };
    const first = await repo.grant(input);
    const second = await repo.grant(input);
    expect(first.created).toBe(true);
    expect(second).toMatchObject({ created: false });
    await repo.revoke(first.entitlement.id, at(1));
    expect((await repo.findById(first.entitlement.id))?.revokedAt).toEqual(at(1));
    expect((await repo.grant(input)).created).toBe(true);
    expect(await repo.listForUser(input.userId)).toHaveLength(2);
  });

  it("never lets a code be used more often than its limit, even at the same moment", async () => {
    const repo = createMongoUnlockCodeRepository();
    const code = await repo.create({
      code: "LIMITED1",
      kind: "promo",
      label: "test",
      maxUses: 2,
      status: "active",
      courseIds: [],
      now: NOW,
    });
    const people = [id(), id(), id(), id()];
    const outcomes = await Promise.all(people.map((p) => repo.redeem(code.id, p, NOW)));
    expect(outcomes.filter((o) => o === "ok")).toHaveLength(2);
    expect(outcomes.filter((o) => o === "exhausted")).toHaveLength(2);
    expect((await repo.findById(code.id))?.usedCount).toBe(2);
    expect(await repo.listRedemptions(code.id)).toHaveLength(2);
    const winner = people[outcomes.indexOf("ok")] ?? "";
    expect(await repo.redeem(code.id, winner, NOW)).toBe("already");

    await repo.update(code.id, { expiresAt: at(-1), maxUses: null });
    expect(await repo.redeem(code.id, id(), NOW)).toBe("expired");
    await repo.update(code.id, { status: "disabled", expiresAt: undefined });
    expect(await repo.redeem(code.id, id(), NOW)).toBe("inactive");
    expect((await repo.list({ page: 1, pageSize: 10, q: "limit" })).total).toBe(1);
  });

  it("keeps one referral per invitee and counts them correctly", async () => {
    const repo = createMongoReferralRepository();
    const referrerId = id();
    const code = await repo.createCode({ userId: referrerId, code: "ABCD2345", now: NOW });
    expect((await repo.createCode({ userId: referrerId, code: "ZZZZ9999", now: NOW })).id).toBe(
      code.id,
    );
    expect((await repo.findCode("abcd2345"))?.userId).toBe(referrerId);

    const base = {
      referrerId,
      code: code.code,
      ipPrefix: "10.0.0",
      status: "pending" as const,
      createdAt: new Date(),
    };
    const inviteeId = id();
    const one = await repo.create({ ...base, inviteeId, emailKey: "k1" });
    expect((await repo.create({ ...base, inviteeId, emailKey: "k1" })).id).toBe(one.id);
    await repo.create({ ...base, inviteeId: id(), emailKey: "k2" });

    await repo.update(one.id, { status: "qualified", qualifiedAt: NOW });
    expect(await repo.countByStatus(referrerId)).toMatchObject({ qualified: 1, pending: 1 });
    expect(await repo.countQualifiedFromNetwork(referrerId, "10.0.0")).toBe(1);
    expect(await repo.countCreatedSince(code.code, new Date(Date.now() - 60_000))).toBe(2);
    expect(await repo.existsOtherWithEmailKey("k1", inviteeId)).toBe(false);
    expect(await repo.existsOtherWithEmailKey("k2", inviteeId)).toBe(true);
    expect((await repo.list({ status: "pending", page: 1, pageSize: 10 })).total).toBe(1);

    await repo.appendEvent({ at: NOW, type: "qualified", referrerId, variant: 3 });
    expect((await repo.funnel(at(-1))).byType.qualified).toBe(1);
    expect(await repo.eventsByDay(at(-1), "qualified")).toEqual([{ day: "2026-12-04", count: 1 }]);
  });

  it("lists live sessions and signs out every other device", async () => {
    const repo = createMongoSessionRepository();
    const userId = id();
    const make = (tokenHash: string, family: string) =>
      repo.create({
        userId,
        tokenHash,
        family,
        createdAt: new Date(),
        lastUsedAt: new Date(),
        expiresAt: new Date(Date.now() + 3_600_000),
        absoluteExpiresAt: new Date(Date.now() + 7_200_000),
        userAgentSummary: "Test",
        ipPrefix: "10.0.0",
      });
    const old = await make("h1", "keep");
    await make("h2", "keep");
    await make("h3", "other");
    await repo.markRotated(old.id, new Date());
    expect(await repo.listActiveForUser(userId, new Date())).toHaveLength(2);
    await repo.setMfaVerified("keep", NOW);
    await repo.setReauth("keep", NOW);
    expect(await repo.findByTokenHash("h2")).toMatchObject({ mfaVerifiedAt: NOW, reauthAt: NOW });
    await repo.revokeAllForUser(userId, "keep");
    expect(await repo.findByTokenHash("h3")).toBeNull();
    await repo.revokeFamily("keep");
    expect(await repo.findByTokenHash("h2")).toBeNull();
  });
});
