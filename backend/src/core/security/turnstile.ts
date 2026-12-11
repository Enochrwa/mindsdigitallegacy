/**
 * Cloudflare Turnstile: the "are you a person?" check on public forms (ADR-0016).
 *
 * The website's widget gives the browser a single-use token, the browser sends it in the
 * `X-Turnstile-Token` header, and the API asks Cloudflare whether it is genuine before doing any work.
 * A header keeps the strict body schemas unchanged. The check FAILS CLOSED: if Cloudflare cannot be
 * reached the request is refused, otherwise an outage (or a blocked connection) would switch it off.
 * The visitor's IP address is deliberately not forwarded.
 */
import type { RequestHandler } from "express";
import { AppError } from "../errors.js";

export const TURNSTILE_HEADER = "X-Turnstile-Token";
const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
/** Cloudflare's documented upper bound for a token. */
const MAX_TOKEN_LENGTH = 2048;
const TIMEOUT_MS = 5000;

/** Which form the token was made for. The website renders each widget with the same name. */
export type HumanAction = "register" | "login" | "forgot-password" | "resend-verification" | "lead";

export type HumanCheckOutcome = "passed" | "failed" | "unavailable";

export interface HumanCheck {
  verify(token: string, action: HumanAction): Promise<HumanCheckOutcome>;
}

interface SiteverifyResponse {
  success?: unknown;
  action?: unknown;
  "error-codes"?: unknown;
}

export function createTurnstileCheck(
  secret: string,
  onProblem: (problem: string) => void = () => undefined,
  fetchImpl: typeof fetch = fetch,
): HumanCheck {
  return {
    async verify(token, action) {
      // Judged here, not in the route middleware, so no request-controlled value decides whether to check.
      if (token === "" || token.length > MAX_TOKEN_LENGTH) return "failed";
      try {
        const response = await fetchImpl(VERIFY_URL, {
          method: "POST",
          body: new URLSearchParams({ secret, response: token }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!response.ok) {
          onProblem(`siteverify answered ${String(response.status)}`);
          return "unavailable";
        }
        const body = (await response.json()) as SiteverifyResponse;
        if (body.success === true) {
          // A token made on one form must not be spent on another.
          const made = typeof body.action === "string" ? body.action : "";
          return made === "" || made === action ? "passed" : "failed";
        }
        const codes: unknown[] = Array.isArray(body["error-codes"]) ? body["error-codes"] : [];
        // Our own misconfiguration or Cloudflare's fault, not the visitor's: say so in the logs.
        const ours = codes.filter(
          (c): c is string =>
            c === "missing-input-secret" || c === "invalid-input-secret" || c === "internal-error",
        );
        if (ours.length > 0) {
          onProblem(`siteverify: ${ours.join(", ")}`);
          return "unavailable";
        }
        return "failed";
      } catch {
        onProblem("siteverify could not be reached");
        return "unavailable";
      }
    },
  };
}

/** Route middleware. Without a configured check (no secret) requests pass unchanged. */
export function requireHuman(check: HumanCheck | undefined, action: HumanAction): RequestHandler {
  return async (req, _res, next) => {
    if (check === undefined) return next();
    // Every request goes to the check; an empty or oversized token is refused inside it.
    const outcome = await check.verify(req.get(TURNSTILE_HEADER) ?? "", action);
    switch (outcome) {
      case "passed":
        return next();
      case "unavailable":
        return next(
          new AppError(
            503,
            "TURNSTILE_UNAVAILABLE",
            "The security check is unavailable. Please try again shortly.",
          ),
        );
      default:
        return next(
          new AppError(
            403,
            "TURNSTILE_FAILED",
            "The security check did not pass. Please try again.",
          ),
        );
    }
  };
}
