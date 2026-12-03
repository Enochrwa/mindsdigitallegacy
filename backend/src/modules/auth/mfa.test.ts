import { describe, expect, it } from "vitest";
import { errorOf } from "../../testing/fixtures.js";
import { CSRF, PASSWORD, harness } from "../../testing/harness.js";
import { fakeProvider } from "../../testing/memory.oauth.js";
import type { ProviderAdapter, ProviderId } from "../oauth/oauth.types.js";

const T0 = new Date("2026-12-03T10:00:00Z");
const WEB = "http://localhost:3000";

/** `start` is the app's clock; staff helpers in the shared harness use the real clock, so staff tests pass `new Date()`. */
function setup(start: Date = T0) {
  let now = start;
  const google = fakeProvider("google", {
    ada: { subject: "g-ada", email: "ada@example.rw", emailVerified: true, name: "Ada Uwase" },
  });
  const t = harness({
    now: () => now,
    oauthProviders: new Map<ProviderId, ProviderAdapter>([["google", google]]),
  });
  const advance = (ms: number): void => {
    now = new Date(now.getTime() + ms);
  };
  const as = (cookie: string) => ({
    get: (path: string) => t.api.get(`/api/v1${path}`).set("Cookie", cookie),
    send: (method: "post" | "put" | "patch" | "delete", path: string, body?: object) => {
      const req = t.api[method](`/api/v1${path}`).set(CSRF).set("Cookie", cookie);
      return body === undefined ? req : req.send(body);
    },
  });
  return { t, advance, as, now: () => now };
}
type S = ReturnType<typeof setup>;

const body = (res: { body: unknown }): Record<string, unknown> =>
  res.body as Record<string, unknown>;
const cookiesOf = (res: { headers: Record<string, unknown> }): string[] =>
  (res.headers["set-cookie"] as string[] | undefined) ?? [];
const cookieNamed = (res: { headers: Record<string, unknown> }, name: string): string | undefined =>
  cookiesOf(res)
    .find((c) => c.startsWith(`${name}=`))
    ?.split(";")[0];
const spaced = (code: string): string => `${code.slice(0, 3)} ${code.slice(3)}`;

async function turnOn(s: S, cookie: string) {
  const me = s.as(cookie);
  const secret = body(await me.send("post", "/users/me/mfa/setup"))["secret"] as string;
  const enable = await me.send("post", "/users/me/mfa/enable", { code: s.t.codeAt(secret, T0) });
  expect(enable.status).toBe(200);
  return { secret, recovery: body(enable)["recoveryCodes"] as string[] };
}

async function passwordStep(s: S, email = "ada@example.rw") {
  const res = await s.t.api.post("/api/v1/auth/login").send({ email, password: PASSWORD });
  return body(res)["mfaToken"] as string;
}

describe("typing codes the way authenticator apps show them", () => {
  it("accepts '123 456' at sign-in and never counts the spacing as a wrong guess", async () => {
    const s = setup();
    const { cookie } = await s.t.learner("ada@example.rw");
    const { secret } = await turnOn(s, cookie);
    s.advance(60_000);
    const mfaToken = await passwordStep(s);
    const code = s.t.codeAt(secret, s.now());
    const res = await s.t.api.post("/api/v1/auth/login/mfa").send({ mfaToken, code: spaced(code) });
    expect(res.status).toBe(200);
    expect(s.t.users.all.get(s.t.idOf("ada@example.rw"))?.failedLogins).toBe(0);
  });

  it("accepts recovery codes in lower case, without the dash, or with a space", async () => {
    const s = setup();
    const { cookie } = await s.t.learner("ada@example.rw");
    const { recovery } = await turnOn(s, cookie);
    const [a = "", b = "", c = ""] = recovery;
    for (const typed of [a.toLowerCase(), b.replace("-", ""), c.replace("-", " ")]) {
      const mfaToken = await passwordStep(s);
      const res = await s.t.api.post("/api/v1/auth/login/mfa").send({ mfaToken, code: typed });
      expect(res.status).toBe(200);
    }
  });

  it("accepts a spaced code when turning two-step on", async () => {
    const s = setup();
    const { cookie } = await s.t.learner("ada@example.rw");
    const me = s.as(cookie);
    const secret = body(await me.send("post", "/users/me/mfa/setup"))["secret"] as string;
    const res = await me.send("post", "/users/me/mfa/enable", {
      code: spaced(s.t.codeAt(secret, T0)),
    });
    expect(res.status).toBe(200);
  });
});

describe("a code works once, even when two requests race", () => {
  it("lets exactly one of two simultaneous sign-ins with the same code through", async () => {
    const s = setup();
    const { cookie } = await s.t.learner("ada@example.rw");
    const { secret } = await turnOn(s, cookie);
    s.advance(60_000);
    const [t1, t2] = [await passwordStep(s), await passwordStep(s)];
    const code = s.t.codeAt(secret, s.now());
    const results = await Promise.all(
      [t1, t2].map((mfaToken) => s.t.api.post("/api/v1/auth/login/mfa").send({ mfaToken, code })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  it("lets exactly one of two simultaneous sign-ins with the same recovery code through", async () => {
    const s = setup();
    const { cookie } = await s.t.learner("ada@example.rw");
    const { recovery } = await turnOn(s, cookie);
    const [t1, t2] = [await passwordStep(s), await passwordStep(s)];
    const results = await Promise.all(
      [t1, t2].map((mfaToken) =>
        s.t.api.post("/api/v1/auth/login/mfa").send({ mfaToken, code: recovery[0] }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  });
});

describe("lock-out", () => {
  it("says 'too many attempts' (429) once locked, and a right code no longer opens it", async () => {
    const s = setup();
    const { cookie } = await s.t.learner("ada@example.rw");
    const { secret } = await turnOn(s, cookie);
    s.advance(60_000);
    const mfaToken = await passwordStep(s);
    for (let i = 0; i < 5; i += 1) {
      const bad = await s.t.api.post("/api/v1/auth/login/mfa").send({ mfaToken, code: "000000" });
      expect(bad.status).toBe(400);
    }
    const right = s.t.codeAt(secret, s.now());
    const locked = await s.t.api.post("/api/v1/auth/login/mfa").send({ mfaToken, code: right });
    expect(locked.status).toBe(429);
    expect(errorOf(locked).code).toBe("TOO_MANY_ATTEMPTS");
  });

  it("is enforced on the staff console check too: a locked staff account cannot keep guessing", async () => {
    const s = setup(new Date());
    const a = await s.t.staff("root@example.rw");
    const fresh = await s.t.login("root@example.rw");
    const verify = (code: string) =>
      s.t.api.post("/api/v1/admin/mfa/verify").set(CSRF).set("Cookie", fresh).send({ code });
    for (let i = 0; i < 5; i += 1) expect((await verify("000000")).status).toBe(400);
    s.advance(60_000);
    const res = await verify(s.t.codeAt(a.secret, s.now()));
    expect(res.status).toBe(429);
    expect(errorOf(res).code).toBe("TOO_MANY_ATTEMPTS");
    // After the lock expires the right code works again.
    s.advance(16 * 60_000);
    expect((await verify(s.t.codeAt(a.secret, s.now()))).status).toBe(204);
  });

  it("accepts a spaced code on the staff console check", async () => {
    const s = setup(new Date());
    const a = await s.t.staff("root@example.rw");
    const fresh = await s.t.login("root@example.rw");
    s.advance(60_000);
    const res = await s.t.api
      .post("/api/v1/admin/mfa/verify")
      .set(CSRF)
      .set("Cookie", fresh)
      .send({ code: spaced(s.t.codeAt(a.secret, s.now())) });
    expect(res.status).toBe(204);
  });
});

describe("signing in with a connected account when two-step verification is on", () => {
  async function googleVisit(s: S) {
    const start = await s.t.api.get("/api/v1/auth/oauth/google/start");
    const state = new URL(String(start.headers["location"])).searchParams.get("state") ?? "";
    return s.t.api
      .get("/api/v1/auth/oauth/google/callback")
      .query({ code: "ada", state })
      .set("Cookie", cookieNamed(start, "mdl_oauth_state") ?? "");
  }

  async function adaWithGoogleAndTwoStep(s: S) {
    const first = await googleVisit(s);
    const done = await s.t.api
      .post("/api/v1/auth/oauth/complete")
      .set(CSRF)
      .set("Cookie", cookieNamed(first, "mdl_oauth_signup") ?? "")
      .send({
        username: "ada-uwase",
        country: "RW",
        categories: ["learner"],
        ageBracket: "16_plus",
        consent: true,
        privacyNoticeVersion: "2026-11",
      });
    const cookie = cookieNamed(done, "mdl_sid") ?? "";
    expect(cookie).not.toBe("");
    return { cookie, ...(await turnOn(s, cookie)) };
  }

  it("does not open a session after the provider: it asks for the code, and then signs in", async () => {
    const s = setup();
    const { secret } = await adaWithGoogleAndTwoStep(s);
    s.advance(60_000);

    const back = await googleVisit(s);
    expect(back.status).toBe(302);
    expect(cookiesOf(back).some((c) => c.startsWith("mdl_sid="))).toBe(false);
    const location = String(back.headers["location"]);
    expect(location.startsWith(`${WEB}/login#mfa=`)).toBe(true);
    // The token sits in the fragment, never in the query string (which servers and logs would see).
    expect(new URL(location).search).toBe("");
    const mfaToken = new URL(location).hash.replace("#mfa=", "");

    const wrong = await s.t.api.post("/api/v1/auth/login/mfa").send({ mfaToken, code: "000000" });
    expect(wrong.status).toBe(400);

    const ok = await s.t.api
      .post("/api/v1/auth/login/mfa")
      .send({ mfaToken, code: spaced(s.t.codeAt(secret, s.now())) });
    expect(ok.status).toBe(200);
    expect((await s.as(s.t.cookieOf(ok)).get("/users/me")).status).toBe(200);
  });

  it("still signs straight in when two-step verification is off", async () => {
    const s = setup();
    const first = await googleVisit(s);
    expect(first.status).toBe(302);
    // (first visit is a sign-up; completing it is covered in oauth.test.ts). A second person with no
    // two-step is unaffected: see 'signs the same person back in next time'.
    expect(String(first.headers["location"])).toBe(`${WEB}/auth/complete`);
  });
});
