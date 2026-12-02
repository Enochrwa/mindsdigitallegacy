import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_PREFS, allows, readPrefs, savePrefs } from "./cookieConsent";

// A tiny stand-in for the browser's storage, so this runs without a DOM.
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
    key: () => null,
    length: 0,
  };
});

describe("cookie preferences", () => {
  it("start with everything optional off", () => {
    expect(readPrefs()).toEqual(DEFAULT_PREFS);
    expect(allows("analytics")).toBe(false);
    expect(allows("marketing")).toBe(false);
  });

  it("remember a choice and when it was made", () => {
    const saved = savePrefs({ analytics: true, marketing: false });
    expect(saved.updatedAt).not.toBeNull();
    expect(readPrefs()).toMatchObject({ analytics: true, marketing: false });
    expect(allows("analytics")).toBe(true);
    expect(allows("marketing")).toBe(false);
  });

  it("can be changed again", () => {
    savePrefs({ analytics: true, marketing: true });
    savePrefs({ analytics: false, marketing: false });
    expect(allows("analytics")).toBe(false);
  });

  it("treat damaged storage as 'nothing allowed'", () => {
    store.set("mdl_cookie_prefs", "{not json");
    expect(readPrefs()).toEqual(DEFAULT_PREFS);
    store.set("mdl_cookie_prefs", JSON.stringify({ analytics: "yes" }));
    expect(allows("analytics")).toBe(false);
  });
});
