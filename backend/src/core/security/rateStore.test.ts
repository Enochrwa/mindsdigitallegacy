import request from "supertest";
import { describe, expect, it } from "vitest";
import { ALLOWED_ORIGIN, buildTestApp } from "../../testing/fixtures.js";
import { createMemoryRateStore, hashKey } from "./rateStore.js";

const post = (app: Parameters<typeof request>[0], path: string, body: object) =>
  request(app).post(path).set("Origin", ALLOWED_ORIGIN).send(body);

describe("shared rate limits", () => {
  it("counts within a window and starts again after it", async () => {
    let time = 0;
    const store = createMemoryRateStore(() => new Date(time));
    expect((await store.hit("k", 1000)).hits).toBe(1);
    expect((await store.hit("k", 1000)).hits).toBe(2);
    await store.undo("k");
    expect((await store.hit("k", 1000)).hits).toBe(2);
    time = 1000;
    expect((await store.hit("k", 1000)).hits).toBe(1);
  });

  it("never stores the raw address", () => {
    const key = hashKey("secret", "auth", "someone@example.rw");
    expect(key).toMatch(/^auth:[\w-]{43}$/);
    expect(key).not.toContain("someone");
  });

  it("gives two instances one sign-in budget", async () => {
    const rateStore = createMemoryRateStore();
    const env = { RATE_LIMIT_AUTH_PER_15MIN: "3" };
    const a = buildTestApp({ env, rateStore });
    const b = buildTestApp({ env, rateStore });
    const body = { email: "nobody@example.rw", password: "wrong password here" };
    const statuses: number[] = [];
    for (const app of [a.app, b.app, a.app, b.app]) {
      statuses.push((await post(app, "/api/v1/auth/login", body)).status);
    }
    expect(statuses).toEqual([401, 401, 401, 429]);
  });

  it("caps reset mail per address and answers the same way", async () => {
    const t = buildTestApp({ env: { RATE_LIMIT_AUTH_PER_15MIN: "100" } });
    await post(t.app, "/api/v1/auth/register", {
      email: "target@example.rw",
      password: "correct horse battery",
      displayName: "Target",
      username: "target_person",
      country: "RW",
      categories: ["learner"],
      ageBracket: "16_plus",
      consent: true,
      privacyNoticeVersion: "2026-11",
    });
    const token = t.mailer.sent.find((m) => m.kind === "verify")?.token;
    await post(t.app, "/api/v1/auth/verify-email", { token });
    const before = t.mailer.sent.length;
    for (let i = 0; i < 5; i += 1) {
      const res = await post(t.app, "/api/v1/auth/password/forgot", {
        email: i % 2 === 0 ? "target@example.rw" : "TARGET@example.rw",
      });
      expect(res.status).toBe(202);
    }
    expect(t.mailer.sent.length - before).toBe(3);
  });
});
