import { describe, expect, it } from "vitest";
import { describeDevice, placeOf } from "./device.js";

describe("describeDevice", () => {
  it.each([
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      "Chrome on Windows",
    ],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0",
      "Edge on Windows",
    ],
    [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15",
      "Safari on macOS",
    ],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1",
      "Safari on iOS",
    ],
    ["Mozilla/5.0 (Android 14; Mobile; rv:121.0) Gecko/121.0 Firefox/121.0", "Firefox on Android"],
    [
      "Mozilla/5.0 (Linux; Android 13; SM-S901B) AppleWebKit/537.36 Chrome/119.0.0.0 Mobile Safari/537.36",
      "Chrome on Android",
    ],
    ["curl/8.4.0", "Script"],
    ["", "Unknown device"],
    ["something odd", "Unknown device"],
  ])("labels %#", (ua, label) => {
    expect(describeDevice(ua)).toBe(label);
  });

  it("copes with missing and hostile input", () => {
    expect(describeDevice(undefined)).toBe("Unknown device");
    expect(describeDevice("\u0000<script>".repeat(500))).not.toContain("\u0000");
  });
});

describe("placeOf", () => {
  it("reads a valid two-letter hint and ignores junk", () => {
    expect(placeOf({ "cf-ipcountry": "rw" })).toBe("RW");
    expect(placeOf({ "x-vercel-ip-country": ["KE"] })).toBe("KE");
    expect(placeOf({ "cf-ipcountry": "XX" })).toBeUndefined();
    expect(placeOf({ "cf-ipcountry": "<script>" })).toBeUndefined();
    expect(placeOf({})).toBeUndefined();
  });
});
