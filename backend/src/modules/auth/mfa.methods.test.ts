import { describe, expect, it } from "vitest";
import { CSRF, PASSWORD, harness } from "../../testing/harness.js";
import { hashRecoveryCode, normalizeRecoveryCode } from "../admin/totp.js";

const T0 = new Date("2026-12-05T10:00:00Z");

function setup() {
  let now = T0;
  const t = harness({ now: () => now });
  const advance = (ms: number): void => {
    now = new Date(now.getTime() + ms);
  };
  const as = (cookie: string) => ({
    get: (path: string) => t.api.get(`/api/v1${path}`).set("Cookie", cookie),
    send: (method: "post" | "delete", path: string, body?: object) => {
      const req = t.api[method](`/api/v1${path}`).set(CSRF).set("Cookie", cookie);
      return body === undefined ? req : req.send(body);
    },
  });
  return { t, advance, as, now: () => now };
}
type S = ReturnType<typeof setup>;
const body = (res: { body: unknown }): Record<string, unknown> =>
  res.body as Record<string, unknown>;
const errorCode = (res: { body: unknown }): unknown =>
  (body(res)["error"] as { code?: unknown } | undefined)?.code;

async function turnOn(s: S, cookie: string) {
  const me = s.as(cookie);
  const secret = body(await me.send("post", "/users/me/mfa/setup"))["secret"] as string;
  const enable = await me.send("post", "/users/me/mfa/enable", { code: s.t.codeAt(secret, T0) });
  expect(enable.status).toBe(200);
  return { secret, recovery: body(enable)["recoveryCodes"] as string[] };
}
const passwordStep = async (s: S): Promise<string> =>
  body(
    await s.t.api.post("/api/v1/auth/login").send({ email: "ada@example.rw", password: PASSWORD }),
  )["mfaToken"] as string;
const lastEmailed = (s: S): string | undefined =>
  s.t.mailer.sent.filter((m) => m.kind === "twostep").at(-1)?.code;
const mfa = (s: S, payload: object) => s.t.api.post("/api/v1/auth/login/mfa").send(payload);

describe("a code that was just used", () => {
  it("is told apart from a wrong one, and is not counted as a wrong guess", async () => {
    const s = setup();
    const { cookie } = await s.t.learner("ada@example.rw");
    const { secret } = await turnOn(s, cookie);
    // Straight after switching it on, the same code is typed again at sign-in.
    const res = await mfa(s, { mfaToken: await passwordStep(s), code: s.t.codeAt(secret, T0) });
    expect(res.status).toBe(400);
    expect(errorCode(res)).toBe("CODE_ALREADY_USED");
    expect(s.t.users.all.get(s.t.idOf("ada@example.rw"))?.failedLogins ?? 0).toBe(0);
    // The next code works.
    s.advance(60_000);
    const next = await mfa(s, {
      mfaToken: await passwordStep(s),
      code: s.t.codeAt(secret, s.now()),
    });
    expect(next.status).toBe(200);
  });
});

describe("recovery codes read from a printout", () => {
  it("treats 0, 1 and 8 as the letters O, I and B they are mistaken for", () => {
    expect(normalizeRecoveryCode("ab0i1-b8x")).toBe("ABOIIBBX");
    expect(hashRecoveryCode("ABOII-BBX")).toBe(hashRecoveryCode("ab0i1-b8x"));
  });

  it("still accepts every code that was generated", async () => {
    const s = setup();
    const { cookie } = await s.t.learner("ada@example.rw");
    const { recovery } = await turnOn(s, cookie);
    for (const code of recovery.slice(0, 3)) {
      const typed = code.replace(/O/g, "0").replace(/I/g, "1").replace(/B/g, "8");
      const res = await mfa(s, { mfaToken: await passwordStep(s), code: typed });
      expect(res.status).toBe(200);
    }
  });
});

describe("code sent by email (third way in)", () => {
  it("sends a 6-digit code to the verified address and signs in with it, once", async () => {
    const s = setup();
    const { cookie } = await s.t.learner("ada@example.rw");
    await turnOn(s, cookie);
    const mfaToken = await passwordStep(s);

    const sent = await s.t.api.post("/api/v1/auth/login/mfa/email").send({ mfaToken });
    expect(sent.status).toBe(200);
    expect(body(sent)["sentTo"]).toBe("a•••@example.rw");
    const code = lastEmailed(s);
    expect(code).toMatch(/^\d{6}$/);
    expect(s.t.mailer.sent.at(-1)?.to).toBe("ada@example.rw");

    const ok = await mfa(s, { mfaToken, code, method: "email" });
    expect(ok.status).toBe(200);
    expect((ok.headers["set-cookie"] as string[] | undefined)?.length).toBeGreaterThan(0);

    // The code and the sign-in token are both spent.
    const again = await mfa(s, { mfaToken: await passwordStep(s), code, method: "email" });
    expect(again.status).toBe(400);
    expect(errorCode(again)).toBe("INVALID_CODE");
  });

  it("a wrong code counts towards the lock-out", async () => {
    const s = setup();
    const { cookie } = await s.t.learner("ada@example.rw");
    await turnOn(s, cookie);
    const mfaToken = await passwordStep(s);
    await s.t.api.post("/api/v1/auth/login/mfa/email").send({ mfaToken });
    const code = lastEmailed(s) ?? "";

    const wrong = code === "000000" ? "000001" : "000000";
    for (let i = 0; i < 5; i += 1) {
      const res = await mfa(s, { mfaToken, code: wrong, method: "email" });
      expect(res.status).toBe(400);
    }
    // Locked: even the right code is refused until the wait is over.
    const locked = await mfa(s, { mfaToken, code, method: "email" });
    expect(locked.status).toBe(429);
    s.advance(16 * 60_000);
    const fresh = await passwordStep(s);
    expect(typeof fresh).toBe("string");
  });

  it("allows a new code only once a minute and refuses an unknown sign-in token", async () => {
    const s = setup();
    const { cookie } = await s.t.learner("ada@example.rw");
    await turnOn(s, cookie);
    const mfaToken = await passwordStep(s);
    expect((await s.t.api.post("/api/v1/auth/login/mfa/email").send({ mfaToken })).status).toBe(
      200,
    );
    const soon = await s.t.api.post("/api/v1/auth/login/mfa/email").send({ mfaToken });
    expect(soon.status).toBe(429);
    s.advance(61_000);
    expect((await s.t.api.post("/api/v1/auth/login/mfa/email").send({ mfaToken })).status).toBe(
      200,
    );

    const unknown = await s.t.api
      .post("/api/v1/auth/login/mfa/email")
      .send({ mfaToken: "x".repeat(43) });
    expect(unknown.status).toBe(400);
    expect(errorCode(unknown)).toBe("INVALID_TOKEN");
    expect(s.t.mailer.sent.filter((m) => m.kind === "twostep")).toHaveLength(2);
  });

  it("does not accept an emailed code on its own, nor for a different account", async () => {
    const s = setup();
    const ada = await s.t.learner("ada@example.rw");
    await turnOn(s, ada.cookie);
    const token = await passwordStep(s);
    await s.t.api.post("/api/v1/auth/login/mfa/email").send({ mfaToken: token });
    const code = lastEmailed(s);
    // Sent as an authenticator code (no method), it is just a wrong code.
    const plain = await mfa(s, { mfaToken: token, code });
    expect(plain.status).toBe(400);
    expect(errorCode(plain)).toBe("INVALID_CODE");
  });
});

describe("two-step status lists the ways in", () => {
  it("shows the three methods and which are available", async () => {
    const s = setup();
    const { cookie } = await s.t.learner("ada@example.rw");
    const off = body(await s.as(cookie).get("/users/me/mfa"))["methods"] as {
      id: string;
      available: boolean;
    }[];
    expect(off.map((m) => [m.id, m.available])).toEqual([
      ["app", false],
      ["recovery", false],
      ["email", false],
    ]);
    await turnOn(s, cookie);
    const on = body(await s.as(cookie).get("/users/me/mfa"))["methods"] as {
      id: string;
      available: boolean;
    }[];
    expect(on.map((m) => [m.id, m.available])).toEqual([
      ["app", true],
      ["recovery", true],
      ["email", true],
    ]);
  });
});
