import { describe, expect, it } from "vitest";
import { countryName, countryOptions, isCountryCode } from "./countries";
import { normaliseUsername, parseTags, usernameProblem } from "./profile";

describe("usernames", () => {
  it("accepts what the API accepts", () => {
    for (const ok of ["ada", "ada_uwase", "a-b-c", "x1y", "  Ada  "]) {
      expect(usernameProblem(ok), ok).toBeNull();
    }
  });
  it("explains what is wrong in plain words", () => {
    expect(usernameProblem("")).toBe("Choose a username");
    for (const bad of ["ab", "-ada", "ada lovelace", "ada!", "a".repeat(31)]) {
      expect(usernameProblem(bad), bad).toMatch(/3 to 30/);
    }
  });
  it("is lower-cased and trimmed", () => {
    expect(normaliseUsername("  ADA_U ")).toBe("ada_u");
  });
});

describe("tags", () => {
  it("splits on commas and new lines and drops duplicates ignoring case", () => {
    expect(parseTags("Excel, excel,\n Python , ,")).toEqual(["Excel", "Python"]);
    expect(parseTags("")).toEqual([]);
  });
});

describe("countries", () => {
  it("lists Rwanda first and everything else by name", () => {
    const list = countryOptions();
    expect(list[0]).toEqual({ code: "RW", name: "Rwanda" });
    expect(list.length).toBeGreaterThan(240);
    const rest = list.slice(1).map((c) => c.name);
    expect(rest).toEqual([...rest].sort((a, b) => a.localeCompare(b, "en")));
  });
  it("knows real codes only, and no retired ones", () => {
    expect(isCountryCode("RW")).toBe(true);
    expect(isCountryCode("GB")).toBe(true);
    expect(isCountryCode("XK")).toBe(true);
    for (const bad of ["UK", "ZZ", "SU", "EU", "rw", ""])
      expect(isCountryCode(bad), bad).toBe(false);
  });
  it("names a country, and falls back to the code", () => {
    expect(countryName("KE")).toBe("Kenya");
    expect(countryName("??")).toBe("??");
  });
});
