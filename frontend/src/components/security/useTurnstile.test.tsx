import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useTurnstile } from "./useTurnstile";
import type { TurnstileApi } from "@/lib/turnstile";

type Handle = ReturnType<typeof useTurnstile>;

function mount(siteKey: string) {
  const handle: { current?: Handle } = {};
  function Probe() {
    handle.current = useTurnstile("login", siteKey);
    return <form>{handle.current.widget}</form>;
  }
  const view = render(<Probe />);
  return { view, hook: () => handle.current as Handle };
}

afterEach(() => {
  delete window.turnstile;
});

describe("useTurnstile", () => {
  it("does nothing without a site key", () => {
    const { view, hook } = mount("");
    expect(view.container.querySelector("div")).toBeNull();
    expect(hook().blocked()).toBe(false);
  });

  it("holds the form until there is a token, spends it once and removes the widget", async () => {
    let solve: (token: string) => void = () => undefined;
    const api: TurnstileApi = {
      render: vi.fn((_node, options) => {
        solve = options.callback;
        return "w1";
      }),
      reset: vi.fn(),
      remove: vi.fn(),
    };
    window.turnstile = api;
    const { view, hook } = mount("site-key");
    await act(() => Promise.resolve());
    expect(hook().blocked()).toBe(true);

    act(() => solve("abc"));
    expect(hook().blocked()).toBe(false);
    expect(hook().token()).toBe("abc");

    act(() => hook().reset());
    expect(api.reset).toHaveBeenCalledWith("w1");
    expect(hook().token()).toBeUndefined();

    view.unmount();
    expect(api.remove).toHaveBeenCalledWith("w1");
  });
});
