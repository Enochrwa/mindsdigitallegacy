import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { navigate, logout } = vi.hoisted(() => ({
  navigate: vi.fn(() => Promise.resolve()),
  logout: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
vi.mock("./api", async (importOriginal) => {
  const original = await importOriginal<typeof import("./api")>();
  return { ...original, api: { ...original.api, auth: { ...original.api.auth, logout } } };
});

import { forgetPerson, useSignOut } from "./session";

const person = { email: "a@example.rw", displayName: "Aline" };

function seeded(): QueryClient {
  const client = new QueryClient();
  client.setQueryData(["me"], person);
  client.setQueryData(["learning"], { courses: ["private progress"] });
  client.setQueryData(["admin", "/users", {}], { rows: ["private admin list"] });
  client.setQueryData(["oauth", "linked"], { identities: ["google"] });
  client.setQueryData(["site"], { public: true });
  client.setQueryData(["oauth", "providers"], [{ id: "google" }]);
  return client;
}

describe("forgetPerson", () => {
  it("marks the session signed out and drops private caches but keeps public ones", () => {
    const client = seeded();
    forgetPerson(client);
    expect(client.getQueryData(["me"])).toBeNull();
    expect(client.getQueryData(["learning"])).toBeUndefined();
    expect(client.getQueryData(["admin", "/users", {}])).toBeUndefined();
    expect(client.getQueryData(["oauth", "linked"])).toBeUndefined();
    expect(client.getQueryData(["site"])).toEqual({ public: true });
    expect(client.getQueryData(["oauth", "providers"])).toEqual([{ id: "google" }]);
  });
});

describe("useSignOut", () => {
  beforeEach(() => {
    navigate.mockClear();
    logout.mockReset();
  });

  const setup = (client: QueryClient) =>
    renderHook(() => useSignOut(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });

  it("ends the session, goes home, then forgets the person", async () => {
    logout.mockResolvedValue({ ok: true, data: undefined });
    const client = seeded();
    const { result } = setup(client);

    let ok = false;
    await act(async () => {
      ok = await result.current();
    });

    expect(ok).toBe(true);
    expect(logout).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith({ to: "/" });
    expect(client.getQueryData(["me"])).toBeNull();
    expect(client.getQueryData(["learning"])).toBeUndefined();
  });

  it("treats an already-ended session as signed out", async () => {
    logout.mockResolvedValue({ ok: false, reason: "unauthenticated" });
    const client = seeded();
    const { result } = setup(client);

    let ok = false;
    await act(async () => {
      ok = await result.current();
    });

    expect(ok).toBe(true);
    expect(client.getQueryData(["me"])).toBeNull();
  });

  it.each(["network", "unavailable", "rate_limited", "forbidden"] as const)(
    "does not claim to be signed out when the server says %s",
    async (reason) => {
      logout.mockResolvedValue({ ok: false, reason });
      const client = seeded();
      const { result } = setup(client);

      let ok = true;
      await act(async () => {
        ok = await result.current();
      });

      expect(ok).toBe(false);
      expect(navigate).not.toHaveBeenCalled();
      expect(client.getQueryData(["me"])).toEqual(person);
      expect(client.getQueryData(["learning"])).toBeDefined();
    },
  );
});
