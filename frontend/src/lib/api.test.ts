import { afterEach, describe, expect, it, vi } from "vitest";
import { api, requestFile } from "./api";

type Init = { method: string; credentials: string; headers: Record<string, string>; body?: string };

function mockFetch(status: number, body?: unknown) {
  const fn = vi
    .fn()
    .mockResolvedValue(new Response(body === undefined ? null : JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fn);
  return fn;
}
const initOf = (fn: ReturnType<typeof vi.fn>): Init => (fn.mock.calls[0] as [string, Init])[1];

afterEach(() => vi.unstubAllGlobals());

describe("api client", () => {
  it("sends credentials and the CSRF header on mutations only", async () => {
    const post = mockFetch(200, { status: "ok" });
    await api.auth.login("a@b.rw", "pw");
    expect(initOf(post).credentials).toBe("include");
    expect(initOf(post).headers["X-Requested-With"]).toBe("mdl-web");

    const get = mockFetch(200, { user: {} });
    await api.users.me();
    expect(initOf(get).headers["X-Requested-With"]).toBeUndefined();
  });

  it("never puts the password in the URL", async () => {
    const fn = mockFetch(200, {});
    await api.auth.login("a@b.rw", "secret-pass-123");
    expect(String(fn.mock.calls[0]?.[0])).not.toContain("secret");
  });

  it("keeps the API's own sentence for video link and upload problems only", async () => {
    mockFetch(424, {
      error: { code: "YOUTUBE_UNAVAILABLE", message: "Could not reach YouTube. Try again." },
    });
    expect(await api.users.me()).toMatchObject({
      ok: false,
      reason: "rejected",
      code: "YOUTUBE_UNAVAILABLE",
      message: "Could not reach YouTube. Try again.",
    });
    // Any other code keeps our own wording: the API's message is not passed on.
    mockFetch(409, { error: { code: "CONFLICT", message: "internal detail" } });
    const other = await api.users.me();
    expect(other).toMatchObject({ reason: "rejected" });
    expect(other).not.toHaveProperty("message");
  });

  it("maps error responses to a closed set of reasons", async () => {
    mockFetch(401, { error: { code: "INVALID_CREDENTIALS" } });
    expect(await api.auth.login("a", "b")).toEqual({ ok: false, reason: "invalid_credentials" });
    mockFetch(401, { error: { code: "UNAUTHENTICATED" } });
    expect(await api.users.me()).toEqual({ ok: false, reason: "unauthenticated" });
    mockFetch(403, { error: { code: "ACCOUNT_NOT_ACTIVE" } });
    expect(await api.auth.login("a", "b")).toEqual({ ok: false, reason: "account_not_active" });
    mockFetch(400, { error: { code: "INVALID_TOKEN" } });
    expect(await api.auth.verifyEmail("t")).toEqual({ ok: false, reason: "invalid_token" });
    mockFetch(429, { error: { code: "RATE_LIMITED" } });
    expect(await api.auth.login("a", "b")).toEqual({ ok: false, reason: "rate_limited" });
    mockFetch(500, { error: { code: "INTERNAL_ERROR", message: "stack trace here" } });
    expect(await api.auth.login("a", "b")).toEqual({ ok: false, reason: "unavailable" });
  });

  it("returns validation problems as field paths and messages only", async () => {
    mockFetch(400, {
      error: {
        code: "VALIDATION_ERROR",
        details: [{ path: "password", message: "Too common" }, "junk", { path: 1 }],
      },
    });
    expect(
      await api.auth.register({
        email: "a@b.rw",
        password: "x",
        displayName: "A",
        username: "ada",
        country: "RW",
        categories: ["learner"],
        ageBracket: "16_plus",
        consent: true,
        privacyNoticeVersion: "1",
      }),
    ).toEqual({
      ok: false,
      reason: "validation",
      problems: [{ path: "password", message: "Too common" }],
    });
  });

  it("reports network failures and handles 204 responses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    expect(await api.auth.logout()).toEqual({ ok: false, reason: "network" });
    mockFetch(204);
    expect(await api.auth.logout()).toEqual({ ok: true, data: undefined });
  });

  it("treats REAUTH_REQUIRED as a refusal the page can answer, not a generic 'forbidden'", async () => {
    mockFetch(403, { error: { code: "REAUTH_REQUIRED" } });
    expect(await api.users.requestEmailChange("new@b.rw")).toMatchObject({
      ok: false,
      reason: "rejected",
      code: "REAUTH_REQUIRED",
    });
  });

  it("keeps a second-step sign-in answer apart from a normal one", async () => {
    mockFetch(200, { status: "mfa_required", mfaToken: "t".repeat(30) });
    const r = await api.auth.login("a@b.rw", "pw");
    expect(r.ok && r.data.status).toBe("mfa_required");
  });

  it("sends a photo as the raw body with its own type, and the CSRF header", async () => {
    const fn = mockFetch(200, { avatarVersion: 1 });
    const file = new Blob(["png"], { type: "image/png" });
    await requestFile("PUT", "/users/me/avatar", file);
    const [url, init] = fn.mock.calls[0] as [
      string,
      RequestInit & { headers: Record<string, string> },
    ];
    expect(url).toContain("/api/v1/users/me/avatar");
    expect(init.body).toBe(file);
    expect(init.headers["Content-Type"]).toBe("image/png");
    expect(init.headers["X-Requested-With"]).toBe("mdl-web");
  });

  it("builds a versioned photo address", async () => {
    const { avatarUrl } = await import("./api");
    expect(avatarUrl("ada", null)).toBeNull();
    expect(avatarUrl("ada", 7)).toMatch(/\/api\/v1\/profiles\/ada\/avatar\?v=7$/);
  });
});
