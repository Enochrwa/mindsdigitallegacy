import { describe, expect, it } from "vitest";
import {
  buildCsp,
  createNonce,
  isEnforcing,
  mediaOriginFrom,
  securityHeaders,
} from "./security-headers";

describe("security headers", () => {
  it("allows only the no-cookie YouTube frame and thumbnail host (ADR-0005)", () => {
    const csp = buildCsp("https://api.example.rw");
    expect(csp).toContain("frame-src https://www.youtube-nocookie.com");
    expect(csp).toContain("img-src 'self' https://i.ytimg.com data:");
    expect(csp).toContain("connect-src 'self' https://api.example.rw");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toMatch(/youtube\.com(?!-)/);
  });

  it("never sets Referrer-Policy to no-referrer on pages (breaks embeds)", () => {
    expect(securityHeaders(undefined)["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
  });

  it("enforces in production, reports only in development, and can be switched either way", () => {
    expect(isEnforcing(undefined, true)).toBe(true);
    expect(isEnforcing(undefined, false)).toBe(false);
    expect(isEnforcing("false", true)).toBe(false);
    expect(isEnforcing("true", false)).toBe(true);
    expect(Object.keys(securityHeaders(undefined, false))).toContain(
      "Content-Security-Policy-Report-Only",
    );
    const enforced = Object.keys(securityHeaders(undefined, true));
    expect(enforced).toContain("Content-Security-Policy");
    expect(enforced).not.toContain("Content-Security-Policy-Report-Only");
  });

  it("allows inline scripts only with this page's nonce", () => {
    const nonce = createNonce();
    expect(nonce).not.toBe(createNonce());
    const csp = buildCsp(undefined, nonce);
    expect(csp).toContain(`script-src 'self' 'nonce-${nonce}';`);
    expect(csp).not.toMatch(/script-src[^;]*unsafe/);
  });

  it("lets profile photos load from a separate API address", () => {
    expect(buildCsp("https://api.example.rw")).toMatch(/img-src [^;]*https:\/\/api\.example\.rw/);
  });

  it("sends violation reports to the API, in both report formats", () => {
    const headers = securityHeaders("https://api.example.rw", false);
    const csp = headers["Content-Security-Policy-Report-Only"] ?? "";
    expect(csp).toContain("report-uri https://api.example.rw/api/v1/csp-report");
    expect(csp).toContain("report-to csp");
    expect(headers["Reporting-Endpoints"]).toBe('csp="https://api.example.rw/api/v1/csp-report"');
  });

  it("reports to the same origin when the site forwards /api to the API (no separate API address)", () => {
    expect(buildCsp(undefined)).toContain("report-uri /api/v1/csp-report");
    expect(buildCsp(undefined)).toContain("report-to csp");
    expect(securityHeaders(undefined)["Reporting-Endpoints"]).toBe('csp="/api/v1/csp-report"');
    expect(buildCsp(undefined)).toContain("connect-src 'self'");
  });
});

describe("media origin for uploaded videos", () => {
  it("allows only the configured https origin", () => {
    expect(buildCsp(undefined, undefined, "https://acct.r2.cloudflarestorage.com")).toContain(
      "media-src 'self' https://acct.r2.cloudflarestorage.com;",
    );
    expect(buildCsp(undefined, undefined, undefined)).toContain("media-src 'self';");
  });
  it("ignores anything that is not a plain https origin", () => {
    for (const bad of [
      "http://x.example",
      "https://x.example/path",
      "*",
      "https://x.example; script-src *",
      "",
    ])
      expect(mediaOriginFrom(bad)).toBeUndefined();
    expect(mediaOriginFrom("https://x.example")).toBe("https://x.example");
  });
});

describe("Turnstile in the policy", () => {
  it("allows Cloudflare's script and frame only when the check is on", () => {
    const on = buildCsp(undefined, "abc", undefined, true);
    expect(on).toContain("script-src 'self' 'nonce-abc' https://challenges.cloudflare.com;");
    expect(on).toContain(
      "frame-src https://www.youtube-nocookie.com https://challenges.cloudflare.com;",
    );
    expect(buildCsp(undefined, "abc", undefined, false)).not.toContain("challenges.cloudflare.com");
  });
});
