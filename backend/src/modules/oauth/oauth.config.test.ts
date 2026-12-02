import { describe, expect, it } from "vitest";
import { loadEnv } from "../../config/env.js";
import { oauthStartupReport, redirectUriFor } from "./oauth.config.js";

const SITE = "https://mindsdigitallegacy-sigma.vercel.app";
const RENDER = "https://mindsdigitallegacyserver.onrender.com";

const PROD = {
  NODE_ENV: "production",
  MONGODB_URI: "mongodb+srv://user:pass@cluster.example.mongodb.net/mdl",
  TOTP_ENCRYPTION_KEY: "a-production-key-that-is-at-least-32-characters-long",
  CORS_ORIGINS: SITE,
  WEB_BASE_URL: SITE,
  OAUTH_STATE_KEY: "a-production-oauth-state-key-with-32-chars-or-more",
  OAUTH_GOOGLE_CLIENT_ID: "id",
  OAUTH_GOOGLE_CLIENT_SECRET: "secret",
};

describe("redirectUriFor", () => {
  it("builds the callback address the provider must be given", () => {
    expect(redirectUriFor(SITE, "google")).toBe(`${SITE}/api/v1/auth/oauth/google/callback`);
    expect(redirectUriFor("http://localhost:4000", "github")).toBe(
      "http://localhost:4000/api/v1/auth/oauth/github/callback",
    );
  });

  it("never produces a double slash, because providers compare the address character by character", () => {
    expect(redirectUriFor(`${SITE}/`, "google")).toBe(`${SITE}/api/v1/auth/oauth/google/callback`);
    expect(redirectUriFor(`${SITE}///`, "google")).not.toContain("//api");
  });
});

describe("oauthStartupReport", () => {
  it("lists the exact address to register for every enabled provider", () => {
    const env = loadEnv({ ...PROD, API_PUBLIC_URL: SITE });
    const report = oauthStartupReport(env, ["google", "github"]);
    expect(report.redirects).toEqual([
      { provider: "google", redirectUri: `${SITE}/api/v1/auth/oauth/google/callback` },
      { provider: "github", redirectUri: `${SITE}/api/v1/auth/oauth/github/callback` },
    ]);
  });

  it("falls back to localhost in development, where API_PUBLIC_URL is optional", () => {
    const env = loadEnv({ PORT: "4000" });
    expect(oauthStartupReport(env, ["google"]).redirects[0]?.redirectUri).toBe(
      "http://localhost:4000/api/v1/auth/oauth/google/callback",
    );
  });

  it("is quiet when the API address is the website address (the Vercel forwarder setup)", () => {
    const env = loadEnv({ ...PROD, API_PUBLIC_URL: SITE });
    expect(oauthStartupReport(env, ["google"]).warnings).toEqual([]);
  });

  it("warns in production when the API address differs from the website address", () => {
    const env = loadEnv({ ...PROD, API_PUBLIC_URL: RENDER });
    const { warnings } = oauthStartupReport(env, ["google"]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain(RENDER);
    expect(warnings[0]).toContain(SITE);
    expect(warnings[0]).toMatch(/redirect_uri_mismatch/);
  });

  it("says nothing when no provider is enabled, and nothing in development", () => {
    const prod = loadEnv({ ...PROD, API_PUBLIC_URL: RENDER });
    expect(oauthStartupReport(prod, [])).toEqual({ redirects: [], warnings: [] });
    const dev = loadEnv({
      WEB_BASE_URL: "http://localhost:3000",
      API_PUBLIC_URL: "http://localhost:4000",
    });
    expect(oauthStartupReport(dev, ["google"]).warnings).toEqual([]);
  });
});
