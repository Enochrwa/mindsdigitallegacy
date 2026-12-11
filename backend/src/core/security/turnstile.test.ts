import request from "supertest";
import { describe, expect, it } from "vitest";
import { buildTestApp } from "../../testing/fixtures.js";
import { createTurnstileCheck } from "./turnstile.js";
import type { HumanCheck } from "./turnstile.js";

const reply =
  (body: unknown, status = 200): typeof fetch =>
  () =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));

describe("createTurnstileCheck", () => {
  const verify = (fetchImpl: typeof fetch) =>
    createTurnstileCheck("secret", undefined, fetchImpl).verify("token", "login");

  it("passes a genuine token made for this form", async () => {
    expect(await verify(reply({ success: true, action: "login" }))).toBe("passed");
  });

  it("refuses a rejected token, and one made for another form", async () => {
    expect(await verify(reply({ success: false, "error-codes": ["timeout-or-duplicate"] }))).toBe(
      "failed",
    );
    expect(await verify(reply({ success: true, action: "lead" }))).toBe("failed");
  });

  it("refuses an empty or oversized token without asking Cloudflare", async () => {
    let calls = 0;
    const counting: typeof fetch = () => {
      calls += 1;
      return Promise.resolve(new Response(JSON.stringify({ success: true })));
    };
    const check = createTurnstileCheck("secret", undefined, counting);
    expect(await check.verify("", "login")).toBe("failed");
    expect(await check.verify("x".repeat(2049), "login")).toBe("failed");
    expect(calls).toBe(0);
  });

  it("reports unavailable for a bad secret, an HTTP error or no connection", async () => {
    expect(await verify(reply({ success: false, "error-codes": ["invalid-input-secret"] }))).toBe(
      "unavailable",
    );
    expect(await verify(reply({}, 500))).toBe("unavailable");
    const offline: typeof fetch = () => Promise.reject(new Error("offline"));
    expect(await verify(offline)).toBe("unavailable");
  });
});

describe("protected routes", () => {
  const check: HumanCheck = {
    verify: (token) =>
      Promise.resolve(token === "good" ? "passed" : token === "down" ? "unavailable" : "failed"),
  };
  const routes = [
    "/api/v1/auth/register",
    "/api/v1/auth/login",
    "/api/v1/auth/password/forgot",
    "/api/v1/auth/verify-email/resend",
    "/api/v1/leads",
  ];

  it.each(routes)("%s refuses a missing, bad or unverifiable token", async (path) => {
    const api = request(buildTestApp({ humanCheck: check }).app);
    const missing = await api.post(path).send({});
    expect(missing.body).toMatchObject({ error: { code: "TURNSTILE_FAILED" } });
    const bad = await api.post(path).set("X-Turnstile-Token", "forged").send({});
    expect(bad.status).toBe(403);
    const down = await api.post(path).set("X-Turnstile-Token", "down").send({});
    expect(down.status).toBe(503);
  });

  it.each(routes)("%s goes on to its own validation with a good token", async (path) => {
    const api = request(buildTestApp({ humanCheck: check }).app);
    const res = await api.post(path).set("X-Turnstile-Token", "good").send({});
    expect(res.status).toBe(400);
  });

  it("lets the browser send the header from an allowed origin", async () => {
    const { app } = buildTestApp({ env: { CORS_ORIGINS: "http://localhost:3000" } });
    const res = await request(app)
      .options("/api/v1/auth/login")
      .set("Origin", "http://localhost:3000")
      .set("Access-Control-Request-Method", "POST");
    expect(res.headers["access-control-allow-headers"]).toContain("X-Turnstile-Token");
  });
});
