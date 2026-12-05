import { describe, expect, it } from "vitest";
import { createLogger } from "../../core/logger.js";
import { createMemoryRateStore } from "../../core/security/rateStore.js";
import { memoryAudit, memoryMailer } from "../../testing/memory.js";
import type { AuditAction } from "../audit/audit.js";
import { createMonitor } from "./alerts.js";

function setup() {
  const audit = memoryAudit();
  const mailer = memoryMailer();
  const store = createMemoryRateStore();
  const logger = createLogger({ LOG_LEVEL: "silent", LOG_PRETTY: false });
  const monitor = () =>
    createMonitor({ audit, store, logger, mailer, alertEmail: "founders@example.rw" });
  const happen = async (action: AuditAction, times: number): Promise<void> => {
    for (let i = 0; i < times; i += 1) {
      await audit.append({
        at: new Date(),
        action,
        requestId: "test-request",
        ipPrefix: "10.0.0.0",
        outcome: "failure",
      });
    }
  };
  return { monitor, mailer, happen };
}

describe("alerts", () => {
  it("raises once when a threshold is reached, across instances", async () => {
    const { monitor, mailer, happen } = setup();
    await happen("admin.mfa.failure", 4);
    expect(await monitor().checkAudit()).toEqual([]);
    await happen("admin.mfa.failure", 1);
    expect(await monitor().checkAudit()).toEqual(["admin-mfa-failures"]);
    expect(await monitor().checkAudit()).toEqual([]);
    expect(mailer.sent).toHaveLength(1);
  });

  it("reports role changes and exports at once", async () => {
    const { monitor, happen } = setup();
    await happen("admin.user.roles", 1);
    await happen("admin.export", 1);
    expect(await monitor().checkAudit()).toEqual(["role-change", "data-export"]);
  });

  it("alerts on the fifth server error only", async () => {
    const { monitor, mailer } = setup();
    for (let i = 0; i < 8; i += 1) await monitor().serverError();
    expect(mailer.sent.map((m) => m.kind)).toEqual(["ops_alert"]);
  });
});
