import mongoose from "mongoose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createMongoFeedbackRepository } from "../feedback/feedback.mongo.js";
import { FeedbackModel } from "../feedback/feedback.model.js";
import { createMongoPilotInviteRepository } from "./pilot.mongo.js";
import { PilotInviteModel } from "./pilot.model.js";

/** Runs against a real MongoDB when MONGODB_TEST_URI is set (CI service container). Skipped otherwise. */
const uri = process.env["MONGODB_TEST_URI"];

describe.skipIf(uri === undefined)("pilot invitations and feedback (integration)", () => {
  const invites = createMongoPilotInviteRepository();
  const feedback = createMongoFeedbackRepository();
  const staff = new mongoose.Types.ObjectId().toString();
  const now = new Date("2027-01-12T10:00:00Z");
  const stale = new Date(now.getTime() - 15 * 60_000);

  beforeAll(async () => {
    mongoose.set("sanitizeFilter", true);
    await mongoose.connect(uri as string, { dbName: `mdl_pilot_${Date.now()}` });
    await PilotInviteModel.syncIndexes();
    await FeedbackModel.syncIndexes();
  });
  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  const make = (code: string, over: { expiresAt?: Date; email?: string } = {}) =>
    invites.create({ code, label: `Learner ${code}`, createdBy: staff, now, ...over });

  it("refuses a duplicate code", async () => {
    await make("DUPE2222");
    await expect(make("DUPE2222")).rejects.toThrow("CODE_TAKEN");
  });

  it("lets exactly one of many racing sign-ups take an invitation", async () => {
    await make("RACE3333");
    const results = await Promise.all(
      Array.from({ length: 10 }, () => invites.claim("race3333", now, stale)),
    );
    expect(results.filter((r) => r !== null)).toHaveLength(1);
  });

  it("does not claim an expired or revoked invitation, and reclaims a stale claim", async () => {
    const expired = await make("EXPR4444", { expiresAt: new Date(now.getTime() - 1000) });
    expect(await invites.claim("EXPR4444", now, stale)).toBeNull();
    const revoked = await make("REVK5555");
    expect(await invites.revoke(revoked.id)).toBe(true);
    expect(await invites.claim("REVK5555", now, stale)).toBeNull();
    await make("STAL6666");
    await invites.claim("STAL6666", new Date(now.getTime() - 20 * 60_000), stale);
    expect(await invites.claim("STAL6666", now, stale)).not.toBeNull();
    expect(expired.status).toBe("active");
  });

  it("releases, uses, counts and forgets the account", async () => {
    const inv = await make("USED7777");
    const claimed = await invites.claim("USED7777", now, stale);
    expect(claimed?.id).toBe(inv.id);
    await invites.release(inv.id);
    expect((await invites.findById(inv.id))?.status).toBe("active");
    await invites.claim("USED7777", now, stale);
    const user = new mongoose.Types.ObjectId().toString();
    await invites.markUsed(inv.id, user, now);
    expect((await invites.findById(inv.id))?.usedBy).toBe(user);
    expect(await invites.revoke(inv.id)).toBe(false);
    expect(await invites.admittedCount(stale)).toBeGreaterThanOrEqual(1);
    expect(await invites.forgetUser(user)).toBe(1);
    const after = await invites.findById(inv.id);
    expect(after?.status).toBe("used");
    expect(after?.usedBy).toBeUndefined();
    const counts = await invites.counts(now);
    expect(counts.used).toBeGreaterThanOrEqual(1);
    expect(counts.expired).toBeGreaterThanOrEqual(1);
  });

  it("filters the list by status and search", async () => {
    const expired = await invites.list({ page: 1, pageSize: 50, status: "expired" }, now);
    expect(expired.items.map((i) => i.code)).toContain("EXPR4444");
    const active = await invites.list({ page: 1, pageSize: 50, status: "active" }, now);
    expect(active.items.map((i) => i.code)).not.toContain("EXPR4444");
    const found = await invites.list({ page: 1, pageSize: 50, q: "dupe" }, now);
    expect(found.items.map((i) => i.code)).toEqual(["DUPE2222"]);
  });

  it("stores, triages, summarises and deletes feedback", async () => {
    const user = new mongoose.Types.ObjectId().toString();
    const a = await feedback.create({
      userId: user,
      category: "bug",
      rating: 2,
      message: "The video did not play",
      path: "/learning",
      createdAt: now,
    });
    await feedback.create({
      userId: user,
      category: "praise",
      rating: 5,
      message: "Loved the first lesson",
      path: "/courses",
      createdAt: now,
    });
    const summary = await feedback.summary();
    expect(summary).toMatchObject({ total: 2, ratingCount: 2, ratingAverage: 3.5 });
    expect(summary.byCategory).toMatchObject({ bug: 1, praise: 1 });
    const updated = await feedback.setStatus(a.id, {
      status: "resolved",
      staffNote: "Fixed",
      by: staff,
      at: now,
    });
    expect(updated).toMatchObject({ status: "resolved", staffNote: "Fixed" });
    expect((await feedback.list({ page: 1, pageSize: 10, status: "new" })).total).toBe(1);
    expect(await feedback.listForUser(user)).toHaveLength(2);
    expect(await feedback.removeForUser(user)).toBe(2);
    expect((await feedback.summary()).total).toBe(0);
  });
});
