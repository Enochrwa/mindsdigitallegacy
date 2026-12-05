/**
 * Alerts for the founders (story H8). Reads the audit log for signs of trouble and counts server errors.
 * An alert names a rule and a count, never a person, so it is safe to send by email. Details stay in the
 * audit log, which only staff can read.
 */
import type { Logger } from "../../core/logger.js";
import type { RateStore } from "../../core/security/rateStore.js";
import type { AuditAction, AuditLog } from "../audit/audit.js";
import type { Mailer } from "../auth/mailer.js";

const MINUTE = 60_000;

export interface AlertRule {
  name: string;
  actions: readonly AuditAction[];
  atLeast: number;
  withinMs: number;
  says: string;
}

export const ALERT_RULES: readonly AlertRule[] = [
  {
    name: "admin-mfa-failures",
    actions: ["admin.mfa.failure"],
    atLeast: 5,
    withinMs: 15 * MINUTE,
    says: "Repeated wrong codes at the staff console",
  },
  {
    name: "sign-in-failures",
    actions: ["auth.login.failure"],
    atLeast: 50,
    withinMs: 15 * MINUTE,
    says: "Many failed sign-ins",
  },
  {
    name: "session-reuse",
    actions: ["auth.session.reuse_detected"],
    atLeast: 1,
    withinMs: 15 * MINUTE,
    says: "A signed-out session token was used again",
  },
  {
    name: "role-change",
    actions: ["admin.user.roles", "admin.mfa.reset"],
    atLeast: 1,
    withinMs: 15 * MINUTE,
    says: "A staff role or second factor was changed",
  },
  {
    name: "data-export",
    actions: ["admin.export"],
    atLeast: 1,
    withinMs: 15 * MINUTE,
    says: "Data was exported from the console",
  },
];

/** Server errors: this many in the window raises one alert. */
const ERRORS = { name: "server-errors", atLeast: 5, withinMs: 15 * MINUTE };

interface Deps {
  audit: AuditLog;
  store: RateStore;
  logger: Logger;
  mailer: Mailer;
  /** Where alerts are emailed. Without it they are only logged. */
  alertEmail?: string | undefined;
  now?: () => Date;
}

export function createMonitor({ audit, store, logger, mailer, alertEmail, now }: Deps) {
  const clock = now ?? ((): Date => new Date());

  async function raise(name: string, says: string, count: number, withinMs: number): Promise<void> {
    const minutes = Math.round(withinMs / MINUTE);
    logger.error({ alert: name, count, minutes }, "alert");
    if (alertEmail !== undefined) {
      await mailer.sendOpsAlert(
        alertEmail,
        name,
        `${says}: ${String(count)} in ${String(minutes)} minutes.`,
      );
    }
  }

  /** True for the first instance to ask within the window, so one event is not announced by each. */
  const first = async (name: string, windowMs: number): Promise<boolean> =>
    (await store.hit(`alert:${name}`, windowMs)).hits === 1;

  return {
    async checkAudit(): Promise<string[]> {
      const raised: string[] = [];
      for (const rule of ALERT_RULES) {
        const { total } = await audit.list({
          actions: rule.actions,
          from: new Date(clock().getTime() - rule.withinMs),
          page: 1,
          pageSize: 1,
        });
        if (total >= rule.atLeast && (await first(rule.name, rule.withinMs))) {
          await raise(rule.name, rule.says, total, rule.withinMs);
          raised.push(rule.name);
        }
      }
      return raised;
    },

    async serverError(): Promise<void> {
      const { hits } = await store.hit(`count:${ERRORS.name}`, ERRORS.withinMs);
      // Exactly at the threshold: one alert per window, counted across instances.
      if (hits === ERRORS.atLeast) {
        await raise(ERRORS.name, "The API answered with server errors", hits, ERRORS.withinMs);
      }
    },
  };
}
