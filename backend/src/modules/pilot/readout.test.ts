import { describe, expect, it } from "vitest";
import {
  MIN_REFERRERS_PER_VARIANT,
  buildReadout,
  compareVariants,
  median,
  normalCdf,
  twoProportionP,
  wilson,
} from "./readout.js";
import type { ReadoutInput, VariantReadout } from "./readout.js";
import type { ReferralEvent, ReferralEventType } from "../referrals/referrals.types.js";

const NOW = new Date("2027-01-20T10:00:00Z");
const ev = (
  type: ReferralEventType,
  referrerId: string,
  variant?: number,
  inviteeId?: string,
): ReferralEvent => ({ at: NOW, type, referrerId, variant, inviteeId });

const input = (over: Partial<ReadoutInput> = {}): ReadoutInput => ({
  now: NOW,
  days: 30,
  accounts: { registered: 0, verified: 0 },
  events: [],
  codesByVariant: {},
  platformThreshold: 3,
  courses: [],
  feedback: {
    total: 0,
    byStatus: { new: 0, seen: 0, resolved: 0 },
    byCategory: { bug: 0, idea: 0, content: 0, praise: 0, other: 0 },
    ratingCount: 0,
    ratingAverage: null,
  },
  ...over,
});

describe("statistics", () => {
  it("normalCdf matches known values", () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 6);
    expect(normalCdf(1.959964)).toBeCloseTo(0.975, 4);
    expect(normalCdf(-1.959964)).toBeCloseTo(0.025, 4);
  });

  it("wilson interval is wide for tiny samples and never leaves 0 to 1", () => {
    const small = wilson(1, 2);
    expect(small?.[0]).toBeGreaterThanOrEqual(0);
    expect(small?.[1]).toBeLessThanOrEqual(1);
    expect((small?.[1] ?? 0) - (small?.[0] ?? 0)).toBeGreaterThan(0.6);
    const [lo, hi] = wilson(50, 100) ?? [0, 0];
    expect(lo).toBeCloseTo(0.404, 2);
    expect(hi).toBeCloseTo(0.596, 2);
    expect(wilson(0, 0)).toBeNull();
    expect(wilson(0, 10)?.[0]).toBeCloseTo(0, 10);
    expect(wilson(10, 10)?.[1]).toBeCloseTo(1, 10);
  });

  it("two-proportion test: clear gap is significant, equal rates are not", () => {
    expect(twoProportionP(10, 100, 30, 100)).toBeLessThan(0.01);
    expect(twoProportionP(20, 100, 20, 100)).toBeCloseTo(1, 6);
    expect(twoProportionP(5, 0, 1, 10)).toBeNull();
    expect(twoProportionP(0, 10, 0, 10)).toBe(1);
  });

  it("median of odd, even and empty lists", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe("variant comparison", () => {
  const arm = (key: string, referrers: number, unlocked: number, per = 1): VariantReadout => ({
    key,
    label: `${key} friends`,
    threshold: Number(key),
    referrers,
    sharers: referrers,
    visits: 0,
    attributed: 0,
    qualified: Math.round(referrers * per),
    held: 0,
    rejected: 0,
    unlockedReferrers: unlocked,
    unlockRate: (unlocked / referrers) * 100,
    unlockInterval: null,
    signupsPerReferrer: per,
  });

  it("says there is no experiment when only the default group exists", () => {
    expect(compareVariants([]).verdict).toBe("no_experiment");
  });

  it("refuses to pick a winner from a small pilot, and says how many more are needed", () => {
    const c = compareVariants([arm("3", 12, 9), arm("5", 14, 4)]);
    expect(c.verdict).toBe("too_early");
    expect(c.leader).toBeNull();
    expect(c.needMorePerGroup).toBe(MIN_REFERRERS_PER_VARIANT - 12);
    expect(c.message).toContain("Too early");
  });

  it("calls a clear difference once both groups are big enough", () => {
    const c = compareVariants([arm("3", 60, 40, 2), arm("5", 60, 15, 3)]);
    expect(c.verdict).toBe("clear_difference");
    expect(c.leader).toBe("3");
    expect(c.pValue).toBeLessThan(0.05);
  });

  it("reports no clear difference when rates are close", () => {
    const c = compareVariants([arm("3", 60, 30), arm("5", 60, 28)]);
    expect(c.verdict).toBe("no_clear_difference");
    expect(c.leader).toBeNull();
  });
});

describe("buildReadout", () => {
  it("counts a funnel, nets out revocations and splits by variant", () => {
    const events: ReferralEvent[] = [
      ev("visit", "r1", 3),
      ev("attributed", "r1", 3, "i1"),
      ev("attributed", "r1", 3, "i2"),
      ev("qualified", "r1", 3, "i1"),
      ev("qualified", "r1", 3, "i2"),
      ev("revoked", "r1", 3, "i2"),
      ev("attributed", "r2", 5, "i3"),
      ev("needs_review", "r2", 5, "i3"),
      ev("approved", "r2", 5, "i3"),
      ev("unlocked", "r1", 3),
    ];
    const r = buildReadout(input({ events, codesByVariant: { "3": 2, "5": 2 } }));
    expect(r.funnel.attributed).toBe(3);
    const three = r.variants.find((v) => v.key === "3");
    const five = r.variants.find((v) => v.key === "5");
    expect(three).toMatchObject({
      referrers: 2,
      attributed: 2,
      qualified: 1,
      unlockedReferrers: 1,
    });
    expect(three?.unlockRate).toBe(50);
    expect(five).toMatchObject({ qualified: 1, held: 1, unlockedReferrers: 0 });
    expect(r.referral.referrersWithInvites).toBe(2);
    expect(r.referral.medianQualifiedPerReferrer).toBe(1);
    expect(r.referral.heldOrRejectedShare).toBe(33.3);
  });

  it("marks measures unknown until there is enough data, and never invents a number", () => {
    const r = buildReadout(input());
    expect(r.accounts.verifiedRate).toBeNull();
    expect(r.health.every((m) => m.status === "unknown")).toBe(true);
    expect(r.comparison.verdict).toBe("no_experiment");
  });

  it("grades measures once there is data", () => {
    const r = buildReadout(
      input({
        accounts: { registered: 20, verified: 12 },
        courses: [{ slug: "c", title: "Course", active: 8, completed: 2, locked: 1, started: 9 }],
      }),
    );
    const byKey = Object.fromEntries(r.health.map((m) => [m.key, m]));
    expect(byKey["verified_rate"]).toMatchObject({ value: "60%", status: "warn" });
    expect(byKey["start_rate"]).toMatchObject({ value: "90%", status: "good" });
    expect(byKey["completion"]).toMatchObject({ value: "20%", status: "warn" });
    expect(byKey["email_delivery"]?.status).toBe("unknown");
  });

  it("never reports more learners started than have access", () => {
    const r = buildReadout(
      input({
        courses: [{ slug: "c", title: "C", active: 2, completed: 0, locked: 0, started: 9 }],
      }),
    );
    expect(r.courses[0]?.startRate).toBe(100);
  });
});
