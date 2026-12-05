import { createHmac } from "node:crypto";

/**
 * Counters for rate limits that must hold across API instances (story H5). A counter lives for one fixed
 * window; the first hit after it ends starts a new one.
 */
export interface RateStore {
  hit(key: string, windowMs: number): Promise<{ hits: number; resetAt: Date }>;
  /** Takes one hit back. Never goes below zero. */
  undo(key: string): Promise<void>;
  clear(key: string): Promise<void>;
}

/** Keys hold IP addresses and email addresses, so only a keyed hash of them is ever stored. */
export function hashKey(secret: string, scope: string, value: string): string {
  return `${scope}:${createHmac("sha256", secret).update(value).digest("base64url")}`;
}

/** One process only. Used in tests, local development and when no database is configured. */
export function createMemoryRateStore(now: () => Date = () => new Date()): RateStore {
  const counters = new Map<string, { hits: number; resetAt: Date }>();
  let nextSweep = 0;
  return {
    hit(key, windowMs) {
      const at = now().getTime();
      // Drop finished windows now and then, so the map cannot grow for ever.
      if (at >= nextSweep) {
        for (const [k, v] of counters) if (v.resetAt.getTime() <= at) counters.delete(k);
        nextSweep = at + 60_000;
      }
      const current = counters.get(key);
      const next =
        current === undefined || current.resetAt.getTime() <= at
          ? { hits: 1, resetAt: new Date(at + windowMs) }
          : { hits: current.hits + 1, resetAt: current.resetAt };
      counters.set(key, next);
      return Promise.resolve(next);
    },
    undo(key) {
      const current = counters.get(key);
      if (current !== undefined && current.hits > 0) current.hits -= 1;
      return Promise.resolve();
    },
    clear(key) {
      counters.delete(key);
      return Promise.resolve();
    },
  };
}
