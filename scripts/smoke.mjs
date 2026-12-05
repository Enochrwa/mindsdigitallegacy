#!/usr/bin/env node
// Smoke test for a deployed copy of the platform (Sprint 7, P1). Run after every deploy and after every rollback:
//
//   node scripts/smoke.mjs --api https://api.example.com [--web https://www.example.com] [--wait 300]
//
// It asks only questions any visitor could ask, changes nothing, and prints one plain line per check. Exit 0 when
// everything passed, 1 otherwise. `--wait` keeps retrying for that many seconds, because a host that has just
// deployed (or a free-tier API that was asleep) needs a few minutes before it answers.
import { pathToFileURL } from "node:url";

const sleepReal = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @typedef {{ name: string; ok: boolean; detail: string }} Check
 * @param {{ api: string; web?: string; waitSeconds?: number; fetchImpl?: typeof fetch; sleep?: (ms: number) => Promise<void>; now?: () => number }} opts
 * @returns {Promise<{ ok: boolean; checks: Check[] }>}
 */
export async function runSmoke(opts) {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? sleepReal;
  const now = opts.now ?? Date.now;
  const api = opts.api.replace(/\/+$/, "");
  const web = (opts.web ?? "").replace(/\/+$/, "");
  const deadline = now() + (opts.waitSeconds ?? 0) * 1000;
  /** @type {Check[]} */
  const checks = [];

  /** GET with retries on network errors and 5xx until the deadline (one try when no wait was asked for). */
  async function get(url, init) {
    for (;;) {
      try {
        const res = await fetchImpl(url, { redirect: "manual", signal: AbortSignal.timeout(30_000), ...init });
        if (res.status < 500 || now() >= deadline) return res;
      } catch (err) {
        if (now() >= deadline) return { error: err instanceof Error ? err.message : String(err) };
      }
      await sleep(10_000);
    }
  }
  const record = (name, ok, detail) => checks.push({ name, ok, detail });
  async function json(res) {
    try {
      return await res.json();
    } catch {
      return null;
    }
  }

  // ---------------------------------------------------------------- the API
  const health = await get(`${api}/api/v1/health`);
  if ("error" in health) record("API answers", false, health.error);
  else {
    const body = await json(health);
    record("API answers", health.status === 200 && body?.status === "ok", `HTTP ${health.status}`);
    const h = health.headers;
    record("API sends nosniff and hides its framework", h.get("x-content-type-options") === "nosniff" && !h.get("x-powered-by"), "security headers");
    if (api.startsWith("https://"))
      record("API tells browsers to use https only", Boolean(h.get("strict-transport-security")), "strict-transport-security");
  }
  const ready = await get(`${api}/api/v1/ready`);
  record("API can reach its database", !("error" in ready) && ready.status === 200, "error" in ready ? ready.error : `HTTP ${ready.status}`);

  const status = await get(`${api}/api/v1/status`);
  const statusBody = "error" in status ? null : await json(status);
  record("Public status says operational", statusBody?.status === "operational", statusBody ? String(statusBody.status) : "no answer");

  const site = await get(`${api}/api/v1/site`);
  const siteBody = "error" in site ? null : await json(site);
  record("Site settings load", typeof siteBody?.registrationOpen === "boolean", "error" in site ? site.error : `HTTP ${site.status}`);

  const pilot = await get(`${api}/api/v1/pilot`);
  const pilotBody = "error" in pilot ? null : await json(pilot);
  record("Pilot status loads", typeof pilotBody?.inviteOnly === "boolean", "error" in pilot ? pilot.error : `HTTP ${pilot.status}`);

  // The staff API must refuse a stranger. Anything but 401 or 403 here is a serious fault.
  const admin = await get(`${api}/api/v1/admin/pilot/summary`);
  record("Staff API refuses a stranger", !("error" in admin) && (admin.status === 401 || admin.status === 403), "error" in admin ? admin.error : `HTTP ${admin.status}`);

  // ---------------------------------------------------------------- the website
  if (web !== "") {
    const home = await get(`${web}/`);
    record("Website answers", !("error" in home) && home.status === 200 && (home.headers.get("content-type") ?? "").includes("text/html"), "error" in home ? home.error : `HTTP ${home.status}`);
    if (!("error" in home)) {
      const csp = home.headers.get("content-security-policy") ?? home.headers.get("content-security-policy-report-only");
      record("Website sends a Content-Security-Policy", Boolean(csp), csp ? "present" : "missing");
    }
    for (const path of ["/status", "/support", "/privacy"]) {
      const res = await get(`${web}${path}`);
      record(`Website page ${path}`, !("error" in res) && res.status === 200, "error" in res ? res.error : `HTTP ${res.status}`);
    }
    const card = await get(`${web}/og/default.png`);
    record("Preview image is served", !("error" in card) && card.status === 200 && (card.headers.get("content-type") ?? "").includes("image/png"), "error" in card ? card.error : `HTTP ${card.status}`);
    // The browser only ever talks to the website: its forwarder to the API must work, or nobody can sign in.
    const proxied = await get(`${web}/api/v1/health`);
    const proxiedBody = "error" in proxied ? null : await json(proxied);
    record("Website forwards /api to the API", proxiedBody?.status === "ok", "error" in proxied ? proxied.error : `HTTP ${proxied.status}`);
  }

  return { ok: checks.every((c) => c.ok), checks };
}

function parseArgs(argv) {
  const out = { api: "", web: "", waitSeconds: 0 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--api") out.api = argv[++i] ?? "";
    else if (arg === "--web") out.web = argv[++i] ?? "";
    else if (arg === "--wait") out.waitSeconds = Number(argv[++i] ?? 0);
    else throw new Error(`unknown option: ${arg}`);
  }
  if (!/^https?:\/\/[^\s/]+/.test(out.api)) throw new Error("--api needs an address such as https://api.example.com");
  if (out.web !== "" && !/^https?:\/\/[^\s/]+/.test(out.web)) throw new Error("--web needs an address such as https://www.example.com");
  if (!Number.isFinite(out.waitSeconds) || out.waitSeconds < 0) throw new Error("--wait needs a number of seconds");
  return out;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { ok, checks } = await runSmoke(parseArgs(process.argv.slice(2)));
    for (const c of checks) console.log(`${c.ok ? "ok  " : "FAIL"} ${c.name} (${c.detail})`);
    console.log(ok ? "\nSmoke test passed." : "\nSmoke test FAILED. Do not leave this release live without looking: see docs/12-deployment.md, section 12 (rollback).");
    process.exit(ok ? 0 : 1);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(2);
  }
}
