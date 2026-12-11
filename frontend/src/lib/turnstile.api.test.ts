import { afterEach, describe, expect, it, vi } from "vitest";
import { api, failureFor } from "./api";

afterEach(() => vi.unstubAllGlobals());

describe("Turnstile and the API client", () => {
  it("sends the token as a header, only when there is one", async () => {
    const fetchMock = vi.fn((_url: string, _init: RequestInit) =>
      Promise.resolve(new Response("{}", { status: 200 })),
    );
    vi.stubGlobal("fetch", fetchMock);
    await api.auth.login("a@example.rw", "secret", "tok");
    await api.auth.login("a@example.rw", "secret");
    const headers = fetchMock.mock.calls.map((c) => c[1].headers as Record<string, string>);
    expect(headers[0]?.["X-Turnstile-Token"]).toBe("tok");
    expect(headers[1]).not.toHaveProperty("X-Turnstile-Token");
  });

  it("names a refused or unavailable check", () => {
    for (const [status, code] of [
      [403, "TURNSTILE_FAILED"],
      [503, "TURNSTILE_UNAVAILABLE"],
    ] as const) {
      expect(failureFor(status, { error: { code } })).toEqual({ ok: false, reason: "human_check" });
    }
  });
});
