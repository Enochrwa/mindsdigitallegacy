import { describe, expect, it } from "vitest";
import { sniffImage } from "./avatar.js";
import {
  country,
  isCountryCode,
  isTimeZone,
  profilePatchSchema,
  suggestUsername,
  tagList,
  username,
} from "./profile.rules.js";

describe("username", () => {
  it("is lower-cased and trimmed", () => {
    expect(username.parse("  Ada_Uwase ")).toBe("ada_uwase");
  });
  it.each(["ab", "-ada", "ada space", "ada!", "a".repeat(31), "admin", "Support", "mdl"])(
    "rejects %s",
    (v) => {
      expect(username.safeParse(v).success).toBe(false);
    },
  );
});

describe("country and time zone", () => {
  it("accepts real regions only", () => {
    expect(country.parse("rw")).toBe("RW");
    expect(isCountryCode("ZZ")).toBe(false);
    expect(isCountryCode("Rwanda")).toBe(false);
    // Retired and alias codes the runtime still knows are not countries a person can pick.
    for (const retired of ["UK", "SU", "AN", "YU", "EU", "UN"]) {
      expect(isCountryCode(retired), retired).toBe(false);
    }
    expect(isCountryCode("GB")).toBe(true);
    expect(isCountryCode("XK")).toBe(true);
  });
  it("accepts IANA zones only", () => {
    expect(isTimeZone("Africa/Kigali")).toBe(true);
    expect(isTimeZone("Mars/Base")).toBe(false);
  });
});

describe("tag lists and patches", () => {
  it("drops duplicates ignoring case and caps the size", () => {
    expect(tagList.parse(["Excel", "excel", " Python "])).toEqual(["Excel", "Python"]);
    expect(tagList.safeParse(Array.from({ length: 21 }, (_, i) => `t${String(i)}`)).success).toBe(
      false,
    );
  });
  it("requires at least one change and refuses unknown fields", () => {
    expect(profilePatchSchema.safeParse({}).success).toBe(false);
    expect(profilePatchSchema.safeParse({ roles: ["admin"] }).success).toBe(false);
    expect(profilePatchSchema.safeParse({ bio: null }).success).toBe(true);
  });
});

describe("suggestUsername", () => {
  it("builds a valid suggestion, or nothing", () => {
    expect(suggestUsername("Ada Uwase", "ada@example.rw")).toBe("ada-uwase");
    expect(suggestUsername("x", "j@example.rw")).toBe("");
    expect(suggestUsername(undefined, "admin@example.rw")).toBe("");
    expect(username.safeParse(suggestUsername("Ngabo Élise")).success).toBe(true);
  });
});

describe("sniffImage", () => {
  it("recognises PNG, JPEG and WebP by their first bytes", () => {
    expect(sniffImage(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe(
      "image/png",
    );
    expect(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImage(Buffer.from("RIFF\u0000\u0000\u0000\u0000WEBPVP8 "))).toBe("image/webp");
  });
  it("refuses everything else", () => {
    expect(sniffImage(Buffer.from("<svg/>"))).toBeNull();
    expect(sniffImage(Buffer.from("GIF89a"))).toBeNull();
    expect(sniffImage(Buffer.alloc(0))).toBeNull();
  });
});
