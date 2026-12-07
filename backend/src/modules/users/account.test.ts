import { describe, expect, it } from "vitest";
import { errorOf } from "../../testing/fixtures.js";
import { CSRF, PASSWORD, harness } from "../../testing/harness.js";

const T0 = new Date("2026-12-01T10:00:00Z");

/** A harness with a clock the test can move, and a few request helpers bound to one signed-in cookie. */
function setup() {
  let now = T0;
  const t = harness({ now: () => now });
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
  return { t, advance, as };
}

const body = (res: { body: unknown }): Record<string, unknown> =>
  res.body as Record<string, unknown>;
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("not really a picture, but it has the right first bytes"),
]);

describe("personal information", () => {
  it("is collected at sign-up and shown back on the account", async () => {
    const { t, as } = setup();
    const { cookie } = await t.learner("ada@example.rw", {
      username: "Ada_U",
      country: "rw",
      categories: ["learner", "professional", "learner"],
      organization: "  Kigali  Labs ",
      city: "Kigali",
      phone: "+250 788 000 000",
    });
    const user = body(await as(cookie).get("/users/me"))["user"] as Record<string, unknown>;
    expect(user).toMatchObject({
      username: "ada_u", // lower-cased
      country: "RW", // upper-cased
      categories: ["learner", "professional"], // de-duplicated
      organization: "Kigali Labs", // tidied
      phone: "+250788000000", // spaces dropped
      language: "en",
      timeZone: "Africa/Kigali",
      profileComplete: true,
    });
    // Email and phone start out private; the rest follows the profile's visibility.
    expect(user["privacy"]).toMatchObject({
      visibility: "members",
      discoverable: false,
      show: { email: false, phone: false },
    });
    expect(Object.keys(user)).not.toContain("passwordHash");
  });

  it("requires a username, country and category at sign-up", async () => {
    const { t } = setup();
    for (const missing of ["username", "country", "categories"]) {
      const payload: Record<string, unknown> = {
        email: `${missing}@example.rw`,
        password: PASSWORD,
        displayName: "Test",
        username: "someone",
        country: "RW",
        categories: ["learner"],
        ageBracket: "16_plus",
        consent: true,
        privacyNoticeVersion: "2026-11",
      };
      delete payload[missing];
      const res = await t.api.post("/api/v1/auth/register").send(payload);
      expect(res.status, missing).toBe(400);
    }
  });

  it("lets a person edit their details, and rejects bad values and unknown fields", async () => {
    const { t, as } = setup();
    const { cookie } = await t.learner("ada@example.rw");
    const me = as(cookie);
    const ok = await me.send("patch", "/users/me", {
      displayName: "Ada Uwase",
      bio: "I teach <b>spreadsheets</b>",
      skills: ["Excel", "excel", "  Python "],
      interests: ["Robotics"],
      language: "rw",
      timeZone: "Africa/Kigali",
      country: "KE",
    });
    expect(ok.status).toBe(200);
    expect(body(ok)["user"]).toMatchObject({
      displayName: "Ada Uwase",
      bio: "I teach bspreadsheets/b", // angle brackets never reach the database
      skills: ["Excel", "Python"],
      language: "rw",
      country: "KE",
    });

    expect((await me.send("patch", "/users/me", { country: "ZZ" })).status).toBe(400);
    expect((await me.send("patch", "/users/me", { timeZone: "Mars/Base" })).status).toBe(400);
    expect((await me.send("patch", "/users/me", { phone: "call me" })).status).toBe(400);
    expect((await me.send("patch", "/users/me", {})).status).toBe(400);
    // Mass assignment: roles, email, consent and the rest are not editable here.
    for (const field of [
      { roles: ["admin"] },
      { email: "x@example.rw" },
      { ageBracket: "16_plus" },
    ]) {
      expect((await me.send("patch", "/users/me", field)).status).toBe(400);
    }
    expect(t.users.all.get(t.idOf("ada@example.rw"))?.roles).toEqual(["learner"]);

    // An empty box removes an optional field.
    const cleared = await me.send("patch", "/users/me", { bio: "" });
    expect(body(cleared)["user"]).toMatchObject({ bio: null });
  });

  it("keeps usernames unique, reserved names free and availability checkable", async () => {
    const { t, as } = setup();
    await t.learner("ada@example.rw", { username: "ada" });
    const { cookie } = await t.learner("bob@example.rw", { username: "bob" });

    expect((await as(cookie).send("patch", "/users/me", { username: "ADA" })).status).toBe(409);
    expect((await as(cookie).send("patch", "/users/me", { username: "admin" })).status).toBe(400);
    expect((await as(cookie).send("patch", "/users/me", { username: "bob" })).status).toBe(200);

    const check = (u: string) => t.api.get("/api/v1/auth/username-available").query({ u });
    expect((await check("ada")).body).toMatchObject({ available: false });
    expect((await check("fresh-name")).body).toEqual({ available: true });
    expect((await check("no")).body).toMatchObject({ available: false });
  });

  it("never lets someone else read private details", async () => {
    const { t, as } = setup();
    const ada = await t.learner("ada@example.rw", { username: "ada", phone: "+250788000000" });
    const bob = await t.learner("bob@example.rw", { username: "bob" });
    await as(ada.cookie).send("patch", "/users/me", { bio: "Hello", organization: "MDL" });

    const seen = body(await as(bob.cookie).get("/profiles/ada"))["profile"] as Record<
      string,
      unknown
    >;
    expect(seen).toMatchObject({
      username: "ada",
      bio: "Hello",
      organization: "MDL",
      email: null,
      phone: null,
    });
    expect(Object.keys(seen).sort()).not.toContain("roles");
    expect(JSON.stringify(seen)).not.toContain("ada@example.rw");
  });
});

describe("profile visibility and discovery", () => {
  it("follows public / members / private, with the same 404 for 'hidden' and 'missing'", async () => {
    const { t, as } = setup();
    const ada = await t.learner("ada@example.rw", { username: "ada" });
    const bob = await t.learner("bob@example.rw", { username: "bob" });

    // Default is members-only.
    expect((await t.api.get("/api/v1/profiles/ada")).status).toBe(404);
    expect((await as(bob.cookie).get("/profiles/ada")).status).toBe(200);

    await as(ada.cookie).send("put", "/users/me/privacy", { visibility: "public" });
    expect((await t.api.get("/api/v1/profiles/ada")).status).toBe(200);

    await as(ada.cookie).send("put", "/users/me/privacy", { visibility: "private" });
    const hidden = await as(bob.cookie).get("/profiles/ada");
    const missing = await as(bob.cookie).get("/profiles/nobody");
    expect(hidden.status).toBe(404);
    expect(hidden.body).toEqual({
      error: { ...errorOf(missing), requestId: errorOf(hidden).requestId },
    });
    // The owner can always see their own.
    expect((await as(ada.cookie).get("/profiles/ada")).status).toBe(200);
  });

  it("shows only the optional fields the owner chose to show", async () => {
    const { t, as } = setup();
    const ada = await t.learner("ada@example.rw", { username: "ada", phone: "+250788000000" });
    const bob = await t.learner("bob@example.rw", { username: "bob" });
    await as(ada.cookie).send("patch", "/users/me", { bio: "Hello", skills: ["Excel"] });
    await as(ada.cookie).send("put", "/users/me/privacy", {
      show: { bio: false, phone: true, email: true },
    });
    const seen = body(await as(bob.cookie).get("/profiles/ada"))["profile"] as Record<
      string,
      unknown
    >;
    expect(seen).toMatchObject({
      bio: null,
      skills: ["Excel"],
      phone: "+250788000000",
      email: "ada@example.rw",
    });
  });

  it("lists only members who chose to be found, and never private ones", async () => {
    const { t, as } = setup();
    const ada = await t.learner("ada@example.rw", { username: "ada-found" });
    const hidden = await t.learner("hid@example.rw", { username: "ada-hidden" });
    const viewer = await t.learner("v@example.rw", { username: "viewer" });
    await as(ada.cookie).send("put", "/users/me/privacy", { discoverable: true });
    await as(hidden.cookie).send("put", "/users/me/privacy", { discoverable: false });

    const found = await as(viewer.cookie).get("/profiles?q=ada");
    expect((body(found)["profiles"] as { username: string }[]).map((p) => p.username)).toEqual([
      "ada-found",
    ]);

    await as(ada.cookie).send("put", "/users/me/privacy", { visibility: "private" });
    const after = await as(viewer.cookie).get("/profiles?q=ada");
    expect(body(after)["profiles"]).toEqual([]);
    // Private forces discovery off as well.
    expect(t.users.all.get(t.idOf("ada@example.rw"))?.privacy.discoverable).toBe(false);
  });

  it("keeps learners under 16 private, whatever is asked", async () => {
    const { t, as } = setup();
    await t.signUp("kid@example.rw", {
      username: "kid",
      ageBracket: "under_16",
      guardianEmail: "parent@example.rw",
    });
    const id = t.idOf("kid@example.rw");
    const user = t.users.all.get(id);
    expect(user?.privacy).toMatchObject({ visibility: "private", discoverable: false });
    // Sign-in waits for the guardian; record that, then try to open the profile up.
    t.users.all.set(id, {
      ...(user as NonNullable<typeof user>),
      guardian: { email: "parent@example.rw", consentAt: T0 },
    });
    const res = await as(await t.login("kid@example.rw")).send("put", "/users/me/privacy", {
      visibility: "public",
      discoverable: true,
      show: { email: true, phone: true },
    });
    expect(body(res)["privacy"]).toMatchObject({
      visibility: "private",
      discoverable: false,
      show: { email: false, phone: false },
    });
  });

  it("updates notification choices, and has no switch for security alerts", async () => {
    const { t, as } = setup();
    const { cookie } = await t.learner("ada@example.rw");
    const res = await as(cookie).send("put", "/users/me/notifications", {
      email: false,
      push: true,
    });
    expect(body(res)["notifications"]).toEqual({ email: false, inApp: true, push: true });
    expect(
      (await as(cookie).send("put", "/users/me/notifications", { securityAlerts: false })).status,
    ).toBe(400);
  });
});

describe("profile photo", () => {
  const upload = (t: ReturnType<typeof setup>["t"], cookie: string, type: string, data: Buffer) =>
    t.api
      .put("/api/v1/users/me/avatar")
      .set(CSRF)
      .set("Cookie", cookie)
      .set("Content-Type", type)
      .send(data);

  it("accepts a real image, serves it with safe headers, and removes it on request", async () => {
    const { t, as } = setup();
    const ada = await t.learner("ada@example.rw", { username: "ada" });
    const bob = await t.learner("bob@example.rw", { username: "bob" });

    const put = await upload(t, ada.cookie, "image/png", PNG);
    expect(put.status).toBe(200);
    expect(typeof body(put)["avatarVersion"]).toBe("number");

    const got = await t.api.get("/api/v1/profiles/ada/avatar").set("Cookie", bob.cookie);
    expect(got.status).toBe(200);
    expect(got.headers["content-type"]).toBe("image/png");
    expect(got.headers["x-content-type-options"]).toBe("nosniff");
    expect(got.headers["cache-control"]).toContain("private");
    // Not for anonymous visitors while the profile is members-only.
    expect((await t.api.get("/api/v1/profiles/ada/avatar")).status).toBe(404);

    expect((await as(ada.cookie).send("delete", "/users/me/avatar")).status).toBe(204);
    expect((await t.api.get("/api/v1/profiles/ada/avatar").set("Cookie", bob.cookie)).status).toBe(
      404,
    );
    expect(t.avatars.all.size).toBe(0);
  });

  it("refuses wrong types, disguised files, oversize files and anonymous uploads", async () => {
    const { t } = setup();
    const { cookie } = await t.learner("ada@example.rw");
    // A script or SVG, even if renamed to look like a PNG.
    expect(
      (await upload(t, cookie, "image/png", Buffer.from("<svg onload=alert(1)>"))).status,
    ).toBe(415);
    expect((await upload(t, cookie, "image/svg+xml", Buffer.from("<svg/>"))).status).toBe(415);
    // A JPEG sent as if it were a PNG.
    expect(
      (await upload(t, cookie, "image/png", Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]))).status,
    ).toBe(415);
    // Larger than 256 KB.
    expect(
      (await upload(t, cookie, "image/png", Buffer.concat([PNG, Buffer.alloc(300 * 1024)]))).status,
    ).toBe(413);
    const anon = await t.api
      .put("/api/v1/users/me/avatar")
      .set(CSRF)
      .set("Content-Type", "image/png")
      .send(PNG);
    expect(anon.status).toBe(401);
    expect(t.avatars.all.size).toBe(0);
  });
});

describe("confirming it's you", () => {
  it("allows a sensitive change right after sign-in, then asks again after ten minutes", async () => {
    const { t, advance, as } = setup();
    const { cookie } = await t.learner("ada@example.rw");
    const me = as(cookie);
    expect((await me.send("post", "/users/me/email", { newEmail: "ada2@example.rw" })).status).toBe(
      202,
    );

    advance(11 * 60_000);
    const stale = await me.send("post", "/users/me/email", { newEmail: "ada3@example.rw" });
    expect(stale.status).toBe(403);
    expect(errorOf(stale).code).toBe("REAUTH_REQUIRED");

    const wrong = await me.send("post", "/users/me/reauth", {
      password: "not the password at all",
    });
    expect(wrong.status).toBe(401);
    expect((await me.send("post", "/users/me/reauth", { password: PASSWORD })).status).toBe(204);
    expect((await me.send("post", "/users/me/email", { newEmail: "ada3@example.rw" })).status).toBe(
      202,
    );
  });

  it("counts wrong passwords towards the sign-in lock-out", async () => {
    const { t, as } = setup();
    const { cookie } = await t.learner("ada@example.rw");
    for (let i = 0; i < 5; i += 1) {
      await as(cookie).send("post", "/users/me/reauth", {
        password: `wrong password ${String(i)}`,
      });
    }
    // Locked: even the right password is refused for a while.
    expect((await as(cookie).send("post", "/users/me/reauth", { password: PASSWORD })).status).toBe(
      401,
    );
  });
});

describe("changing the email address", () => {
  it("needs the new mailbox to confirm, and tells the old one", async () => {
    const { t, as } = setup();
    const { cookie } = await t.learner("ada@example.rw");
    const me = as(cookie);

    const res = await me.send("post", "/users/me/email", { newEmail: "NEW@example.rw" });
    expect(res.status).toBe(202);
    const verify = t.mailer.sent.find((m) => m.kind === "email_change");
    expect(verify?.to).toBe("new@example.rw");
    const alert = t.mailer.sent.find(
      (m) => m.kind === "security" && m.update === "email_change_requested",
    );
    expect(alert?.to).toBe("ada@example.rw");
    // Nothing has changed yet, and the pending address is visible to the owner only.
    expect(t.users.all.get(t.idOf("ada@example.rw"))?.email).toBe("ada@example.rw");
    expect(body(await me.get("/users/me"))["user"]).toMatchObject({
      pendingEmail: "new@example.rw",
    });

    const done = await t.api
      .post("/api/v1/auth/email-change/confirm")
      .send({ token: verify?.token });
    expect(done.status).toBe(200);
    expect(t.users.all.get(t.idOf("new@example.rw"))?.emailVerifiedAt).toBeDefined();
    expect(
      t.mailer.sent.some(
        (m) => m.kind === "security" && m.update === "email_changed" && m.to === "ada@example.rw",
      ),
    ).toBe(true);

    // One use only, and the new address now signs in.
    expect(
      (await t.api.post("/api/v1/auth/email-change/confirm").send({ token: verify?.token })).status,
    ).toBe(400);
    expect(
      (await t.api.post("/api/v1/auth/login").send({ email: "new@example.rw", password: PASSWORD }))
        .status,
    ).toBe(200);
  });

  it("answers the same for an address that already has an account", async () => {
    const { t, as } = setup();
    const { cookie } = await t.learner("ada@example.rw");
    await t.learner("bob@example.rw");
    const res = await as(cookie).send("post", "/users/me/email", { newEmail: "bob@example.rw" });
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ status: "check_your_new_inbox" });
    expect(t.mailer.sent.some((m) => m.kind === "existing" && m.to === "bob@example.rw")).toBe(
      true,
    );
    expect(t.mailer.sent.some((m) => m.kind === "email_change")).toBe(false);
  });

  it("invalidates an older link when a newer change is requested, and when cancelled", async () => {
    const { t, as } = setup();
    const { cookie } = await t.learner("ada@example.rw");
    const me = as(cookie);
    await me.send("post", "/users/me/email", { newEmail: "one@example.rw" });
    const first = t.mailer.sent.filter((m) => m.kind === "email_change").at(-1)?.token;
    await me.send("post", "/users/me/email", { newEmail: "two@example.rw" });
    expect(
      (await t.api.post("/api/v1/auth/email-change/confirm").send({ token: first })).status,
    ).toBe(400);

    const second = t.mailer.sent.filter((m) => m.kind === "email_change").at(-1)?.token;
    expect((await me.send("delete", "/users/me/email")).status).toBe(204);
    expect(
      (await t.api.post("/api/v1/auth/email-change/confirm").send({ token: second })).status,
    ).toBe(400);
  });

  it("refuses a link that has expired", async () => {
    const { t, advance, as } = setup();
    const { cookie } = await t.learner("ada@example.rw");
    await as(cookie).send("post", "/users/me/email", { newEmail: "new@example.rw" });
    const token = t.mailer.sent.find((m) => m.kind === "email_change")?.token;
    advance(25 * 60 * 60_000);
    expect((await t.api.post("/api/v1/auth/email-change/confirm").send({ token })).status).toBe(
      400,
    );
  });
});

describe("password", () => {
  it("needs the current password, blocks weak ones and signs other devices out", async () => {
    const { t, as } = setup();
    const first = await t.learner("ada@example.rw");
    const other = await t.login("ada@example.rw");
    const me = as(first.cookie);
    const NEW = "a brand new long passphrase";

    expect(
      (
        await me.send("post", "/users/me/password", {
          currentPassword: "wrong wrong wrong",
          newPassword: NEW,
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await me.send("post", "/users/me/password", {
          currentPassword: PASSWORD,
          newPassword: "short",
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await me.send("post", "/users/me/password", {
          currentPassword: PASSWORD,
          newPassword: PASSWORD,
        })
      ).status,
    ).toBe(400);
    expect(
      (await me.send("post", "/users/me/password", { currentPassword: PASSWORD, newPassword: NEW }))
        .status,
    ).toBe(204);

    expect((await as(other).get("/users/me")).status).toBe(401); // other device signed out
    expect((await me.get("/users/me")).status).toBe(200); // this one stays
    expect(
      (await t.api.post("/api/v1/auth/login").send({ email: "ada@example.rw", password: NEW }))
        .status,
    ).toBe(200);
    expect(
      t.mailer.sent.some((m) => m.kind === "security" && m.update === "password_changed"),
    ).toBe(true);
  });
});

describe("devices and security activity", () => {
  it("lists devices with a friendly label, marks this one, and signs one out", async () => {
    const { t, as } = setup();
    const ua =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
    await t.signUp("ada@example.rw");
    const phone = await t.api
      .post("/api/v1/auth/login")
      .set("User-Agent", ua)
      .set("cf-ipcountry", "rw")
      .send({ email: "ada@example.rw", password: PASSWORD });
    const phoneCookie = t.cookieOf(phone);
    const laptop = await t.login("ada@example.rw");

    const list = body(await as(laptop).get("/users/me/sessions"))["sessions"] as {
      id: string;
      device: string;
      place: string | null;
      current: boolean;
    }[];
    expect(list).toHaveLength(2);
    expect(list.filter((s) => s.current)).toHaveLength(1);
    const chrome = list.find((s) => s.device === "Chrome on Windows");
    expect(chrome?.place).toBe("RW");
    expect(JSON.stringify(list)).not.toContain("Mozilla"); // never the raw user agent

    expect((await as(laptop).send("delete", `/users/me/sessions/${chrome?.id ?? ""}`)).status).toBe(
      204,
    );
    expect((await as(phoneCookie).get("/users/me")).status).toBe(401);
    expect((await as(laptop).get("/users/me")).status).toBe(200);
    expect(
      (await as(laptop).send("delete", "/users/me/sessions/000000000000000000000000")).status,
    ).toBe(404);
  });

  it("signs out other devices or all of them", async () => {
    const { t, as } = setup();
    const a = await t.learner("ada@example.rw");
    const b = await t.login("ada@example.rw");
    expect(
      (await as(a.cookie).send("post", "/users/me/sessions/sign-out", { keepCurrent: true }))
        .status,
    ).toBe(204);
    expect((await as(b).get("/users/me")).status).toBe(401);
    expect((await as(a.cookie).get("/users/me")).status).toBe(200);
    expect(
      (await as(a.cookie).send("post", "/users/me/sessions/sign-out", { keepCurrent: false }))
        .status,
    ).toBe(204);
    expect((await as(a.cookie).get("/users/me")).status).toBe(401);
  });

  it("shows a person's own important events, and counts failed sign-ins", async () => {
    const { t, as } = setup();
    const { cookie } = await t.learner("ada@example.rw");
    await t.api
      .post("/api/v1/auth/login")
      .send({ email: "ada@example.rw", password: "wrong wrong wrong" });
    await as(cookie).send("patch", "/users/me", { bio: "x" });
    await as(cookie).send("post", "/users/me/password", {
      currentPassword: PASSWORD,
      newPassword: "another long passphrase",
    });

    const feed = body(await as(cookie).get("/users/me/security-activity"));
    const titles = (feed["items"] as { title: string }[]).map((i) => i.title);
    expect(titles).toEqual(
      expect.arrayContaining(["Signed in", "Failed sign-in attempt", "Password changed"]),
    );
    expect(titles).not.toContain("Account activity"); // profile edits are not security events
    expect(feed["failedSignInsLast24h"]).toBe(1);
    expect(JSON.stringify(feed)).not.toContain("ada@example.rw");
  });

  it("does not show one person's activity to another", async () => {
    const { t, as } = setup();
    const ada = await t.learner("ada@example.rw");
    const bob = await t.learner("bob@example.rw");
    await as(ada.cookie).send("post", "/users/me/password", {
      currentPassword: PASSWORD,
      newPassword: "another long passphrase",
    });
    const feed = body(await as(bob.cookie).get("/users/me/security-activity"));
    expect((feed["items"] as { title: string }[]).map((i) => i.title)).not.toContain(
      "Password changed",
    );
  });
});

describe("two-step verification", () => {
  async function turnOn(
    t: ReturnType<typeof setup>["t"],
    as: ReturnType<typeof setup>["as"],
    cookie: string,
  ) {
    const me = as(cookie);
    const setupRes = await me.send("post", "/users/me/mfa/setup");
    const secret = body(setupRes)["secret"] as string;
    const enable = await me.send("post", "/users/me/mfa/enable", { code: t.codeAt(secret, T0) });
    return { secret, recovery: body(enable)["recoveryCodes"] as string[] };
  }

  it("is switched on with an authenticator code, and then asked for at sign-in", async () => {
    const { t, advance, as } = setup();
    const { cookie } = await t.learner("ada@example.rw");
    const { secret, recovery } = await turnOn(t, as, cookie);
    expect(recovery).toHaveLength(10);
    expect(t.mailer.sent.some((m) => m.kind === "security" && m.update === "mfa_enabled")).toBe(
      true,
    );
    expect(body(await as(cookie).get("/users/me/mfa"))).toMatchObject({
      enabled: true,
      recoveryCodesLeft: 10,
    });

    // Password alone no longer opens a session.
    advance(60_000);
    const step1 = await t.api
      .post("/api/v1/auth/login")
      .send({ email: "ada@example.rw", password: PASSWORD });
    expect(step1.status).toBe(200);
    expect(step1.body).toMatchObject({ status: "mfa_required" });
    expect(step1.headers["set-cookie"]).toBeUndefined();
    const mfaToken = body(step1)["mfaToken"] as string;

    const bad = await t.api.post("/api/v1/auth/login/mfa").send({ mfaToken, code: "000000" });
    expect(bad.status).toBe(400);
    expect(errorOf(bad).code).toBe("INVALID_CODE");

    advance(30_000); // a fresh 30-second step (the one used to turn it on cannot be replayed)
    const good = await t.api
      .post("/api/v1/auth/login/mfa")
      .send({ mfaToken, code: t.codeAt(secret, new Date(T0.getTime() + 90_000)) });
    expect(good.status).toBe(200);
    expect((await as(t.cookieOf(good)).get("/users/me")).status).toBe(200);
    // The token cannot be used a second time.
    expect(
      (await t.api.post("/api/v1/auth/login/mfa").send({ mfaToken, code: recovery[0] })).status,
    ).toBe(400);
  });

  it("accepts each recovery code once", async () => {
    const { t, as } = setup();
    const { cookie } = await t.learner("ada@example.rw");
    const { recovery } = await turnOn(t, as, cookie);
    const attempt = async (code: string) => {
      const s1 = await t.api
        .post("/api/v1/auth/login")
        .send({ email: "ada@example.rw", password: PASSWORD });
      return t.api.post("/api/v1/auth/login/mfa").send({ mfaToken: body(s1)["mfaToken"], code });
    };
    expect((await attempt(recovery[0] ?? "")).status).toBe(200);
    expect((await attempt(recovery[0] ?? "")).status).toBe(400);
    expect((await attempt(recovery[1] ?? "")).status).toBe(200);
  });

  it("locks guessing: password cannot be reused to reset the code attempts", async () => {
    const { t, as } = setup();
    const { cookie } = await t.learner("ada@example.rw");
    await turnOn(t, as, cookie);
    let lastStatus = 0;
    for (let i = 0; i < 8; i += 1) {
      const s1 = await t.api
        .post("/api/v1/auth/login")
        .send({ email: "ada@example.rw", password: PASSWORD });
      if (s1.status !== 200) {
        lastStatus = s1.status; // locked out at the password step already
        break;
      }
      const r = await t.api
        .post("/api/v1/auth/login/mfa")
        .send({ mfaToken: body(s1)["mfaToken"], code: "123456" });
      lastStatus = r.status;
    }
    expect(lastStatus).toBe(401); // the account is locked: every answer now looks like a wrong password
  });

  it("is turned off only with a code, and staff cannot turn it off", async () => {
    const { t, advance, as } = setup();
    const { cookie } = await t.learner("ada@example.rw");
    const { secret } = await turnOn(t, as, cookie);
    const me = as(cookie);

    expect((await me.send("post", "/users/me/mfa/disable", { code: "000000" })).status).toBe(400);
    advance(60_000);
    expect(
      (
        await me.send("post", "/users/me/mfa/disable", {
          code: t.codeAt(secret, new Date(T0.getTime() + 60_000)),
        })
      ).status,
    ).toBe(204);
    expect(body(await me.get("/users/me/mfa"))).toMatchObject({ enabled: false });
    expect(t.mailer.sent.some((m) => m.kind === "security" && m.update === "mfa_disabled")).toBe(
      true,
    );

    const admin = await t.staff("root@example.rw");
    const res = await t.api
      .post("/api/v1/users/me/mfa/disable")
      .set(CSRF)
      .set("Cookie", admin.cookie)
      .send({ code: t.codeAt(admin.secret, new Date()) });
    expect(res.status).toBe(403);
    expect(errorOf(res).code).toBe("MFA_REQUIRED_FOR_STAFF");
  });

  it("creates new recovery codes that replace the old ones", async () => {
    const { t, advance, as } = setup();
    const { cookie } = await t.learner("ada@example.rw");
    const { secret, recovery } = await turnOn(t, as, cookie);
    advance(60_000);
    const res = await as(cookie).send("post", "/users/me/mfa/recovery-codes", {
      code: t.codeAt(secret, new Date(T0.getTime() + 60_000)),
    });
    const fresh = body(res)["recoveryCodes"] as string[];
    expect(fresh).toHaveLength(10);
    expect(fresh).not.toContain(recovery[0]);
    const s1 = await t.api
      .post("/api/v1/auth/login")
      .send({ email: "ada@example.rw", password: PASSWORD });
    const old = await t.api
      .post("/api/v1/auth/login/mfa")
      .send({ mfaToken: body(s1)["mfaToken"], code: recovery[0] });
    expect(old.status).toBe(400);
  });
});

describe("pausing and closing the account", () => {
  it("deactivates (hides and signs out) and reactivates on the next sign-in", async () => {
    const { t, as } = setup();
    const ada = await t.learner("ada@example.rw", { username: "ada" });
    const bob = await t.learner("bob@example.rw", { username: "bob" });
    await as(ada.cookie).send("put", "/users/me/privacy", { visibility: "public" });
    expect((await as(bob.cookie).get("/profiles/ada")).status).toBe(200);

    expect((await as(ada.cookie).send("post", "/users/me/deactivate")).status).toBe(204);
    expect((await as(ada.cookie).get("/users/me")).status).toBe(401);
    expect((await t.api.get("/api/v1/profiles/ada")).status).toBe(404);
    expect(t.mailer.sent.some((m) => m.kind === "security" && m.update === "account_paused")).toBe(
      true,
    );

    const back = await t.login("ada@example.rw");
    expect((await as(back).get("/users/me")).status).toBe(200);
    expect((await t.api.get("/api/v1/profiles/ada")).status).toBe(200);
  });

  it("tells the person what closing removes and keeps, and disconnects sign-in providers", async () => {
    const { t, as } = setup();
    const { cookie } = await t.learner("ada@example.rw");
    const info = body(await as(cookie).get("/users/me/deletion-info"));
    expect(info["graceDays"]).toBe(30);
    expect((info["removed"] as string[]).length).toBeGreaterThan(2);
    expect((info["kept"] as string[]).length).toBeGreaterThan(1);

    expect((await as(cookie).send("delete", "/users/me", { password: PASSWORD })).status).toBe(204);
    expect(t.mailer.sent.some((m) => m.kind === "security" && m.update === "account_deleted")).toBe(
      true,
    );
  });
});

describe("export", () => {
  it("includes the personal details a person entered, and no secrets", async () => {
    const { t, as } = setup();
    const { cookie } = await t.learner("ada@example.rw", { username: "ada", city: "Kigali" });
    const out = body(await as(cookie).get("/users/me/export"));
    expect(out["account"]).toMatchObject({ username: "ada", city: "Kigali", country: "RW" });
    expect(JSON.stringify(out)).not.toMatch(/passwordHash|secretEnc|tokenHash/);
  });
});

/* eslint-disable @typescript-eslint/no-unsafe-member-access -- supertest types response bodies as any */
describe("learner level and goal (L5)", () => {
  it("stores an optional self-assessed level and goal, and clears them", async () => {
    const t = harness();
    const l = await t.learner("lvl@example.rw");
    const put = (body: object) =>
      t.api.patch("/api/v1/users/me").set(CSRF).set("Cookie", l.cookie).send(body);
    const res = await put({
      skillLevel: "intermediate",
      learningGoal: "  Build a website for my shop ",
    });
    expect(res.status).toBe(200);
    expect(res.body.user.skillLevel).toBe("intermediate");
    expect(res.body.user.learningGoal).toBe("Build a website for my shop");
    // A goal of only spaces clears it; null clears the level.
    const cleared = await put({ learningGoal: "", skillLevel: null });
    expect(cleared.body.user.skillLevel).toBeNull();
    expect(cleared.body.user.learningGoal).toBeNull();
  });

  it("rejects unknown levels and over-long goals, and never shows them on public profiles", async () => {
    const t = harness();
    const l = await t.learner("lvl2@example.rw");
    const put = (body: object) =>
      t.api.patch("/api/v1/users/me").set(CSRF).set("Cookie", l.cookie).send(body);
    expect((await put({ skillLevel: "wizard" })).status).toBe(400);
    expect((await put({ learningGoal: "x".repeat(201) })).status).toBe(400);
    await put({ skillLevel: "beginner", learningGoal: "Learn spreadsheets" });
    const user = [...t.users.all.values()].find((u) => u.email === "lvl2@example.rw");
    const publicRoute = await t.api.get(`/api/v1/profiles/${user?.username ?? "x"}`);
    expect(JSON.stringify(publicRoute.body)).not.toMatch(
      /skillLevel|learningGoal|Learn spreadsheets/,
    );
  });
});
