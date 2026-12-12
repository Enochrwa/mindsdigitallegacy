import { describe, expect, it } from "vitest";
import { MESSAGES, LOCALES, needsReviewNotice, resolveLocale, translate } from "./i18n";

const placeholders = (s: string): string[] =>
  [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1] ?? "").sort();

describe("i18n (M5)", () => {
  it("has the same keys in every language, and no empty strings", () => {
    const keys = Object.keys(MESSAGES.en).sort();
    for (const l of LOCALES) {
      expect(Object.keys(MESSAGES[l]).sort(), l).toEqual(keys);
      for (const k of keys)
        expect(MESSAGES[l][k as keyof typeof MESSAGES.en].trim(), `${l}.${k}`).not.toBe("");
    }
  });
  it("keeps the same placeholders in every translation", () => {
    for (const k of Object.keys(MESSAGES.en) as (keyof typeof MESSAGES.en)[])
      expect(placeholders(MESSAGES.rw[k]), k).toEqual(placeholders(MESSAGES.en[k]));
  });
  it("fills placeholders and leaves unknown ones visible", () => {
    expect(translate("rw", "privacy.summary", { email: "privacy@x.rw" })).toContain("privacy@x.rw");
    expect(translate("en", "privacy.summary")).toContain("{email}");
  });
  it("accepts only known locales from storage or the URL", () => {
    expect(resolveLocale("rw")).toBe("rw");
    expect(resolveLocale("en")).toBe("en");
    for (const bad of ["fr", "", null, undefined, "RW", "rw ", "<script>", "__proto__"])
      expect(resolveLocale(bad as string | null | undefined)).toBeNull();
  });
  it("tells readers the Kinyarwanda is unreviewed until a reviewer is recorded", () => {
    expect(needsReviewNotice("rw")).toBe(true);
    expect(needsReviewNotice("en")).toBe(false);
    expect(MESSAGES.rw["lang.notice"]).toMatch(/English/);
  });
  it("does not carry over untranslated English for visible text", () => {
    const same = (Object.keys(MESSAGES.en) as (keyof typeof MESSAGES.en)[]).filter(
      (k) => MESSAGES.rw[k] === MESSAGES.en[k],
    );
    expect(same).toEqual(["courses.eyebrow"]); // the Academy's brand name is not translated
  });
});
