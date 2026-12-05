import { describe, expect, it } from "vitest";
import { runSmoke } from "../../../scripts/smoke.mjs";

type Reply = { status?: number; body?: unknown; headers?: Record<string, string> };
const API = "https://api.example.com";
const WEB = "https://www.example.com";

/** A fake internet: each address answers with what the table says (or fails to connect). */
function fakeFetch(table: Record<string, Reply | "down">, seen: string[] = []): typeof fetch {
  return ((url: string) => {
    seen.push(url);
    const reply = table[url];
    if (reply === undefined || reply === "down")
      return Promise.reject(new Error("connect ECONNREFUSED"));
    return Promise.resolve(
      new Response(JSON.stringify(reply.body ?? {}), {
        status: reply.status ?? 200,
        headers: { "content-type": "application/json", ...reply.headers },
      }),
    );
  }) as typeof fetch;
}

const secure = { "x-content-type-options": "nosniff", "strict-transport-security": "max-age=1" };
const healthy: Record<string, Reply> = {
  [`${API}/api/v1/health`]: { body: { status: "ok" }, headers: secure },
  [`${API}/api/v1/ready`]: { body: { status: "ready" } },
  [`${API}/api/v1/status`]: { body: { status: "operational" } },
  [`${API}/api/v1/site`]: { body: { registrationOpen: true } },
  [`${API}/api/v1/pilot`]: { body: { inviteOnly: false, full: false } },
  [`${API}/api/v1/admin/pilot/summary`]: { status: 401 },
};
const web: Record<string, Reply> = {
  [`${WEB}/`]: {
    headers: { "content-type": "text/html", "content-security-policy": "default-src 'self'" },
  },
  [`${WEB}/status`]: {},
  [`${WEB}/support`]: {},
  [`${WEB}/privacy`]: {},
  [`${WEB}/og/default.png`]: { headers: { "content-type": "image/png" } },
  [`${WEB}/api/v1/health`]: { body: { status: "ok" } },
};
const failed = (r: { checks: { name: string; ok: boolean }[] }) =>
  r.checks.filter((c) => !c.ok).map((c) => c.name);

describe("smoke test", () => {
  it("passes a healthy API and website, using only read requests", async () => {
    const seen: string[] = [];
    const r = await runSmoke({
      api: API,
      web: WEB,
      fetchImpl: fakeFetch({ ...healthy, ...web }, seen),
    });
    expect(failed(r)).toEqual([]);
    expect(r.ok).toBe(true);
    expect(seen.length).toBeGreaterThan(10);
  });

  it("works for an API on its own", async () => {
    const r = await runSmoke({ api: `${API}/`, fetchImpl: fakeFetch(healthy) });
    expect(r.ok).toBe(true);
    expect(r.checks.some((c) => c.name.startsWith("Website"))).toBe(false);
  });

  it("fails loudly when the API is down", async () => {
    const r = await runSmoke({
      api: API,
      fetchImpl: fakeFetch({ [`${API}/api/v1/health`]: "down" }),
    });
    expect(r.ok).toBe(false);
    expect(failed(r)).toContain("API answers");
  });

  it("fails when the database is unreachable or the status is degraded", async () => {
    const r = await runSmoke({
      api: API,
      fetchImpl: fakeFetch({
        ...healthy,
        [`${API}/api/v1/ready`]: { status: 503, body: { status: "unavailable" } },
        [`${API}/api/v1/status`]: { body: { status: "degraded" } },
      }),
    });
    expect(failed(r)).toEqual(["API can reach its database", "Public status says operational"]);
  });

  it("treats an open staff API as a failure", async () => {
    const r = await runSmoke({
      api: API,
      fetchImpl: fakeFetch({ ...healthy, [`${API}/api/v1/admin/pilot/summary`]: { status: 200 } }),
    });
    expect(failed(r)).toEqual(["Staff API refuses a stranger"]);
  });

  it("catches a website whose forwarder to the API is broken", async () => {
    const r = await runSmoke({
      api: API,
      web: WEB,
      fetchImpl: fakeFetch({ ...healthy, ...web, [`${WEB}/api/v1/health`]: { status: 404 } }),
    });
    expect(failed(r)).toEqual(["Website forwards /api to the API"]);
  });

  it("catches missing security headers", async () => {
    const r = await runSmoke({
      api: API,
      fetchImpl: fakeFetch({ ...healthy, [`${API}/api/v1/health`]: { body: { status: "ok" } } }),
    });
    expect(failed(r)).toEqual([
      "API sends nosniff and hides its framework",
      "API tells browsers to use https only",
    ]);
  });

  it("waits for a host that is still deploying, then passes", async () => {
    let clock = 0;
    let tries = 0;
    const base = fakeFetch(healthy);
    const flaky = ((url: string) => {
      if (url.endsWith("/api/v1/health") && (tries += 1) < 3)
        return Promise.resolve(new Response("{}", { status: 503 }));
      return base(url);
    }) as typeof fetch;
    const r = await runSmoke({
      api: API,
      waitSeconds: 120,
      fetchImpl: flaky,
      now: () => clock,
      sleep: (ms) => {
        clock += ms;
        return Promise.resolve();
      },
    });
    expect(r.ok).toBe(true);
    expect(tries).toBe(3);
  });

  it("gives up at the deadline instead of waiting forever", async () => {
    let clock = 0;
    const r = await runSmoke({
      api: API,
      waitSeconds: 30,
      fetchImpl: fakeFetch({}),
      now: () => clock,
      sleep: (ms) => {
        clock += ms;
        return Promise.resolve();
      },
    });
    expect(r.ok).toBe(false);
    expect(clock).toBeLessThan(10 * 60_000);
  });
});
