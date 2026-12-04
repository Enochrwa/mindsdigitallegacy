import { rateLimit } from "express-rate-limit";
import type { Store } from "express-rate-limit";
import type { RequestHandler } from "express";
import { buildErrorBody } from "../errors.js";
import { hashKey } from "../security/rateStore.js";
import type { RateStore } from "../security/rateStore.js";

interface LimiterOptions {
  windowMs: number;
  limit: number;
  /** Count in a store shared by all instances. `name` keeps this limiter's counters apart. */
  shared?: { store: RateStore; name: string; secret: string } | undefined;
}

/** Adapts our counter store to the interface express-rate-limit expects. */
function sharedStore(
  { store, name, secret }: NonNullable<LimiterOptions["shared"]>,
  windowMs: number,
): Store {
  const key = (client: string): string => hashKey(secret, name, client);
  return {
    localKeys: false,
    prefix: `${name}:`,
    async increment(client) {
      const { hits, resetAt } = await store.hit(key(client), windowMs);
      return { totalHits: hits, resetTime: resetAt };
    },
    decrement: (client) => store.undo(key(client)),
    resetKey: (client) => store.clear(key(client)),
  };
}

/**
 * Per-client rate limiter with the standard `RateLimit` headers. Limits that protect accounts, forms and
 * staff actions pass `shared`, so every API instance spends one budget. The broad flood limits stay in each
 * instance's memory to avoid a database write on every request.
 *
 * Caveat: mobile carriers in Rwanda may put many users behind one IP (CGNAT), so limits on public
 * forms are deliberately generous and rely on validation and the honeypot for abuse control.
 */
export function createLimiter({ windowMs, limit, shared }: LimiterOptions): RequestHandler {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    ...(shared === undefined ? {} : { store: sharedStore(shared, windowMs) }),
    handler: (req, res) => {
      req.log?.warn({ limiter: shared?.name ?? "general" }, "rate limit reached");
      res
        .status(429)
        .json(buildErrorBody(res, "RATE_LIMITED", "Too many requests. Please try again later."));
    },
  });
}
