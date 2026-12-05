import type { FeedbackSummary } from "../feedback/feedback.types.js";
import type { ReferralEvent, ReferralEventType } from "../referrals/referrals.types.js";

/**
 * The pilot readout (Sprint 7, P3): what the first cohort did, and whether the data can already say if
 * "invite 3" or "invite 5" is the better unlock rule. Pure functions over plain data, so every number can
 * be checked by hand in a test. Nothing here talks to a database.
 */

/** Each variant needs at least this many referrers before a difference is believed. */
export const MIN_REFERRERS_PER_VARIANT = 30;
const Z95 = 1.959964;

// ------------------------------------------------------------------ statistics

/** Standard normal cumulative distribution (Abramowitz and Stegun 26.2.17, error below 1e-7). */
export function normalCdf(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const tail =
    d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x >= 0 ? 1 - tail : tail;
}

/** Wilson score interval for a proportion: behaves sensibly for small samples and for 0 or 100 per cent. */
export function wilson(successes: number, n: number, z = Z95): [number, number] | null {
  if (n <= 0) return null;
  const p = successes / n;
  const z2 = z * z;
  const centre = (p + z2 / (2 * n)) / (1 + z2 / n);
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / (1 + z2 / n);
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

/** Two-sided p-value of "both groups share one true rate" (pooled two-proportion z-test). Null when undefined. */
export function twoProportionP(s1: number, n1: number, s2: number, n2: number): number | null {
  if (n1 <= 0 || n2 <= 0) return null;
  const pooled = (s1 + s2) / (n1 + n2);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / n1 + 1 / n2));
  if (se === 0) return 1;
  const z = (s1 / n1 - s2 / n2) / se;
  return Math.min(1, 2 * (1 - normalCdf(Math.abs(z))));
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const hi = sorted[mid] ?? 0;
  return sorted.length % 2 === 1 ? hi : ((sorted[mid - 1] ?? 0) + hi) / 2;
}

const round = (n: number, places = 1): number => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};
const pct = (n: number): number => round(n * 100, 1);

// ------------------------------------------------------------------ shapes

export interface VariantReadout {
  /** "default" (no experiment when the code was made) or the threshold as text. */
  key: string;
  label: string;
  threshold: number | null;
  /** People who have a referral code in this group. */
  referrers: number;
  /** Referrers whose link brought at least one registration in the period. */
  sharers: number;
  visits: number;
  attributed: number;
  /** Verified invitees that counted, minus those later revoked. */
  qualified: number;
  held: number;
  rejected: number;
  /** Referrers who reached the threshold and unlocked. */
  unlockedReferrers: number;
  /** Percent of referrers who unlocked. Null with no referrers. */
  unlockRate: number | null;
  /** 95 per cent interval for the unlock rate, in percent. */
  unlockInterval: [number, number] | null;
  /** Counted invitees per referrer: the growth each person brings. */
  signupsPerReferrer: number | null;
}

export type Verdict = "no_experiment" | "too_early" | "clear_difference" | "no_clear_difference";

export interface Comparison {
  verdict: Verdict;
  /** Keys of the two groups compared, lower threshold first. */
  a: string | null;
  b: string | null;
  /** Percentage points: unlock rate of b minus a. */
  difference: number | null;
  pValue: number | null;
  /** The group with the higher unlock rate, when the difference is clear. */
  leader: string | null;
  /** Referrers each group still needs before the comparison can be trusted. */
  needMorePerGroup: number;
  message: string;
}

export type HealthStatus = "good" | "warn" | "unknown";
export interface HealthMetric {
  key: string;
  label: string;
  /** Display value, or null when it cannot be measured here. */
  value: string | null;
  target: string;
  status: HealthStatus;
  note: string;
}

export interface CourseUsage {
  slug: string;
  title: string;
  /** Learners who currently have access (active or completed). */
  withAccess: number;
  started: number;
  completed: number;
  locked: number;
  startRate: number | null;
  completionRate: number | null;
}

export interface Readout {
  generatedAt: string;
  days: number;
  accounts: { registered: number; verified: number; verifiedRate: number | null };
  funnel: Partial<Record<ReferralEventType, number>>;
  referral: {
    referrersWithInvites: number;
    medianQualifiedPerReferrer: number | null;
    heldOrRejectedShare: number | null;
  };
  variants: VariantReadout[];
  comparison: Comparison;
  courses: CourseUsage[];
  feedback: FeedbackSummary;
  health: HealthMetric[];
}

export interface ReadoutInput {
  now: Date;
  days: number;
  accounts: { registered: number; verified: number };
  events: ReferralEvent[];
  /** Referral codes per variant key. */
  codesByVariant: Record<string, number>;
  /** Platform threshold, used for the "default" group. */
  platformThreshold: number;
  courses: {
    slug: string;
    title: string;
    active: number;
    completed: number;
    locked: number;
    started: number;
  }[];
  feedback: FeedbackSummary;
}

// ------------------------------------------------------------------ build

const keyOf = (variant: number | undefined): string =>
  variant === undefined ? "default" : String(variant);

function variantsFrom(input: ReadoutInput): VariantReadout[] {
  const keys = new Set<string>(Object.keys(input.codesByVariant));
  for (const e of input.events) keys.add(keyOf(e.variant));
  const rows: VariantReadout[] = [];
  for (const key of keys) {
    const mine = input.events.filter((e) => keyOf(e.variant) === key);
    const count = (type: ReferralEventType): number => mine.filter((e) => e.type === type).length;
    const referrers = input.codesByVariant[key] ?? 0;
    const qualifiedBy = new Map<string, number>();
    for (const e of mine) {
      if (e.referrerId === undefined) continue;
      const delta =
        e.type === "qualified" || e.type === "approved" ? 1 : e.type === "revoked" ? -1 : 0;
      if (delta !== 0) qualifiedBy.set(e.referrerId, (qualifiedBy.get(e.referrerId) ?? 0) + delta);
    }
    const qualified = [...qualifiedBy.values()].reduce((n, v) => n + Math.max(0, v), 0);
    const sharers = new Set(
      mine.filter((e) => e.type === "attributed" && e.referrerId).map((e) => e.referrerId),
    ).size;
    const unlockedReferrers = new Set(
      mine.filter((e) => e.type === "unlocked" && e.referrerId).map((e) => e.referrerId),
    ).size;
    const interval = wilson(unlockedReferrers, referrers);
    const threshold = key === "default" ? input.platformThreshold : Number(key);
    rows.push({
      key,
      label: key === "default" ? `Platform setting (${String(threshold)})` : `${key} friends`,
      threshold,
      referrers,
      sharers,
      visits: count("visit"),
      attributed: count("attributed"),
      qualified,
      held: count("needs_review"),
      rejected: count("rejected"),
      unlockedReferrers,
      unlockRate: referrers === 0 ? null : pct(unlockedReferrers / referrers),
      unlockInterval: interval === null ? null : [pct(interval[0]), pct(interval[1])],
      signupsPerReferrer: referrers === 0 ? null : round(qualified / referrers, 2),
    });
  }
  return rows.sort((a, b) => (a.threshold ?? 0) - (b.threshold ?? 0));
}

export function compareVariants(variants: VariantReadout[]): Comparison {
  const arms = variants.filter((v) => v.key !== "default" && v.referrers > 0);
  const [a, b] = arms;
  if (a === undefined || b === undefined) {
    return {
      verdict: "no_experiment",
      a: null,
      b: null,
      difference: null,
      pValue: null,
      leader: null,
      needMorePerGroup: MIN_REFERRERS_PER_VARIANT,
      message:
        "No A/B test has data yet. Turn it on in Settings (for example 3 and 5) so new referrers are split between the two numbers.",
    };
  }
  const need = Math.max(0, MIN_REFERRERS_PER_VARIANT - Math.min(a.referrers, b.referrers));
  const p = twoProportionP(a.unlockedReferrers, a.referrers, b.unlockedReferrers, b.referrers);
  const difference = round((b.unlockRate ?? 0) - (a.unlockRate ?? 0), 1);
  if (need > 0) {
    return {
      verdict: "too_early",
      a: a.key,
      b: b.key,
      difference,
      pValue: p === null ? null : round(p, 3),
      leader: null,
      needMorePerGroup: need,
      message: `Too early to choose. Each group needs about ${String(MIN_REFERRERS_PER_VARIANT)} referrers; the smaller one has ${String(Math.min(a.referrers, b.referrers))}. A small pilot can show whether people understand the rule, not which number is better.`,
    };
  }
  if (p !== null && p < 0.05) {
    const leader = difference > 0 ? b : a;
    const other = leader === a ? b : a;
    return {
      verdict: "clear_difference",
      a: a.key,
      b: b.key,
      difference,
      pValue: round(p, 3),
      leader: leader.key,
      needMorePerGroup: 0,
      message: `${leader.label} unlocks more referrers (${String(leader.unlockRate)}% against ${String(other.unlockRate)}%). Weigh that against growth: ${other.label} brings ${String(other.signupsPerReferrer)} counted sign-ups per referrer, ${leader.label} ${String(leader.signupsPerReferrer)}.`,
    };
  }
  return {
    verdict: "no_clear_difference",
    a: a.key,
    b: b.key,
    difference,
    pValue: p === null ? null : round(p, 3),
    leader: null,
    needMorePerGroup: 0,
    message: `No clear difference in how many referrers unlock. The higher number asks for more invitations, so it brings more sign-ups per person (${String(b.signupsPerReferrer)} against ${String(a.signupsPerReferrer)}); the founders decide whether that growth is worth the extra effort.`,
  };
}

const share = (num: number, den: number): number | null => (den === 0 ? null : pct(num / den));

export function buildReadout(input: ReadoutInput): Readout {
  const funnel: Partial<Record<ReferralEventType, number>> = {};
  for (const e of input.events) funnel[e.type] = (funnel[e.type] ?? 0) + 1;

  const variants = variantsFrom(input);
  const comparison = compareVariants(variants);

  const qualifiedBy = new Map<string, number>();
  for (const e of input.events) {
    if (e.referrerId === undefined) continue;
    const delta =
      e.type === "qualified" || e.type === "approved" ? 1 : e.type === "revoked" ? -1 : 0;
    if (delta !== 0) qualifiedBy.set(e.referrerId, (qualifiedBy.get(e.referrerId) ?? 0) + delta);
  }
  const referrersWithInvites = new Set(
    input.events.filter((e) => e.type === "attributed" && e.referrerId).map((e) => e.referrerId),
  ).size;
  const medianQualified = median(
    [...new Set(input.events.filter((e) => e.type === "attributed").map((e) => e.referrerId))]
      .filter((id): id is string => id !== undefined)
      .map((id) => Math.max(0, qualifiedBy.get(id) ?? 0)),
  );

  const attributed = funnel.attributed ?? 0;
  const heldOrRejected = (funnel.needs_review ?? 0) + (funnel.rejected ?? 0);
  const heldShare = share(heldOrRejected, attributed);

  const courses: CourseUsage[] = input.courses
    .map((c) => {
      const withAccess = c.active + c.completed;
      return {
        slug: c.slug,
        title: c.title,
        withAccess,
        started: c.started,
        completed: c.completed,
        locked: c.locked,
        startRate: share(Math.min(c.started, withAccess), withAccess),
        completionRate: share(c.completed, withAccess),
      };
    })
    .sort((a, b) => b.withAccess - a.withAccess);

  const verifiedRate = share(input.accounts.verified, input.accounts.registered);
  const lowestThreshold = variants.reduce<number>(
    (low, v) => Math.min(low, v.threshold ?? low),
    input.platformThreshold,
  );
  const totalAccess = courses.reduce((n, c) => n + c.withAccess, 0);
  const totalStarted = courses.reduce((n, c) => n + Math.min(c.started, c.withAccess), 0);
  const startRate = share(totalStarted, totalAccess);
  const top = courses[0];

  const grade = (
    value: number | null,
    ok: (v: number) => boolean,
    enough: boolean,
  ): HealthStatus => (value === null || !enough ? "unknown" : ok(value) ? "good" : "warn");
  const text = (v: number | null, suffix = "%"): string | null =>
    v === null ? null : `${String(v)}${suffix}`;

  const health: HealthMetric[] = [
    {
      key: "verified_rate",
      label: "Registered people who verified their email",
      value: text(verifiedRate),
      target: "Above 70%",
      status: grade(verifiedRate, (v) => v >= 70, input.accounts.registered >= 5),
      note: "Placeholder target: set it after the first cohort.",
    },
    {
      key: "median_signups",
      label: "Counted sign-ups per referrer (median)",
      value: medianQualified === null ? null : String(medianQualified),
      target: `At least ${String(lowestThreshold)}`,
      status: grade(medianQualified, (v) => v >= lowestThreshold, referrersWithInvites >= 5),
      note: "Among referrers who brought at least one registration.",
    },
    {
      key: "start_rate",
      label: "People with access who started a lesson",
      value: text(startRate),
      target: "Above 60%",
      status: grade(startRate, (v) => v >= 60, totalAccess >= 5),
      note: "Placeholder target: set it after the first cohort.",
    },
    {
      key: "completion",
      label: top === undefined ? "Completion of the most used course" : `Completion: ${top.title}`,
      value: text(top?.completionRate ?? null),
      target: "Above 35%",
      status: grade(top?.completionRate ?? null, (v) => v >= 35, (top?.withAccess ?? 0) >= 5),
      note: "A first cohort may not have had time to finish a course.",
    },
    {
      key: "held_share",
      label: "Referrals held for review or rejected",
      value: text(heldShare),
      target: "Below 10%",
      status: grade(heldShare, (v) => v < 10, attributed >= 10),
      note: "High numbers mean either abuse or a rule that is too tight for classrooms.",
    },
    {
      key: "email_delivery",
      label: "Email reaches the inbox, not spam",
      value: null,
      target: "Inbox in every test mailbox",
      status: "unknown",
      note: "Measured outside the app: provider dashboard and the mail check (doc 12).",
    },
    {
      key: "latency_errors",
      label: "API speed and error rate",
      value: null,
      target: "Within the budget in doc 17",
      status: "unknown",
      note: "Measured outside the app: uptime check, error alerts and logs (doc 17).",
    },
  ];

  return {
    generatedAt: input.now.toISOString(),
    days: input.days,
    accounts: {
      registered: input.accounts.registered,
      verified: input.accounts.verified,
      verifiedRate,
    },
    funnel,
    referral: {
      referrersWithInvites,
      medianQualifiedPerReferrer: medianQualified,
      heldOrRejectedShare: heldShare,
    },
    variants,
    comparison,
    courses,
    feedback: input.feedback,
    health,
  };
}
