import { pino } from "pino";
import type { Logger, LoggerOptions } from "pino";
import type { Env } from "../config/env.js";
import { safeError } from "./logSafety.js";

export type { Logger };

/**
 * Structured JSON logs. Credentials and cookies are redacted even if a future change logs a
 * whole request by mistake. Pretty printing is opt-in via LOG_PRETTY=true and must only be used
 * where dev dependencies are installed (pino-pretty), never in the production image.
 */
export function loggerOptions(level: string): LoggerOptions {
  return {
    level,
    base: { service: "mdl-api" },
    serializers: { err: safeError },
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        'res.headers["set-cookie"]',
        "*.password",
        "*.token",
        "*.email",
        "*.phone",
      ],
      censor: "[redacted]",
    },
  };
}

export function createLogger(env: Pick<Env, "LOG_LEVEL" | "LOG_PRETTY">): Logger {
  return pino({
    ...loggerOptions(env.LOG_LEVEL),
    ...(env.LOG_PRETTY ? { transport: { target: "pino-pretty" } } : {}),
  });
}
