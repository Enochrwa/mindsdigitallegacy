import type { Env } from "../../config/env.js";
import type { OAuthSettings, ProviderId, ProviderKeys } from "./oauth.types.js";

/** In development without a configured key, a fixed, public one is used. It is refused in production by env.ts. */
export const DEV_STATE_KEY = "mdl-development-only-oauth-state-key-do-not-use!";

function keys(id: string | undefined, secret: string | undefined): ProviderKeys | undefined {
  return id !== undefined && secret !== undefined
    ? { clientId: id, clientSecret: secret }
    : undefined;
}

/** A provider is enabled exactly when both its client id and secret are set. */
export function oauthSettings(env: Env): OAuthSettings {
  return {
    google: keys(env.OAUTH_GOOGLE_CLIENT_ID, env.OAUTH_GOOGLE_CLIENT_SECRET),
    microsoft: keys(env.OAUTH_MICROSOFT_CLIENT_ID, env.OAUTH_MICROSOFT_CLIENT_SECRET),
    github: keys(env.OAUTH_GITHUB_CLIENT_ID, env.OAUTH_GITHUB_CLIENT_SECRET),
    facebook: keys(env.OAUTH_FACEBOOK_CLIENT_ID, env.OAUTH_FACEBOOK_CLIENT_SECRET),
    linkedin: keys(env.OAUTH_LINKEDIN_CLIENT_ID, env.OAUTH_LINKEDIN_CLIENT_SECRET),
    microsoftTenant: env.OAUTH_MICROSOFT_TENANT,
    facebookVersion: env.OAUTH_FACEBOOK_GRAPH_VERSION,
  };
}

export const apiPublicUrl = (env: Env): string =>
  env.API_PUBLIC_URL ?? `http://localhost:${String(env.PORT)}`;
export const stateKey = (env: Env): string => env.OAUTH_STATE_KEY ?? DEV_STATE_KEY;

/**
 * The exact address a provider must be told to send people back to. It is built in one place so the address the
 * API sends, the address it logs at start-up and the address the provider console holds can be compared by eye.
 * It must match the provider's registered address character for character (scheme, host, path, no trailing slash).
 */
export const redirectUriFor = (publicUrl: string, provider: ProviderId): string =>
  `${publicUrl.replace(/\/+$/, "")}/api/v1/auth/oauth/${provider}/callback`;

export interface OAuthStartupReport {
  /** One line per enabled provider: what to register in that provider's console. */
  redirects: { provider: ProviderId; redirectUri: string }[];
  /** Things that look wrong. Empty when the setup looks consistent. */
  warnings: string[];
}

/**
 * What to tell the operator at start-up. Most "redirect_uri_mismatch" problems are a difference between
 * API_PUBLIC_URL and what is registered in the provider console, so the exact address is printed once, plainly.
 */
export function oauthStartupReport(env: Env, enabled: readonly ProviderId[]): OAuthStartupReport {
  const base = apiPublicUrl(env);
  const warnings: string[] = [];
  if (enabled.length > 0 && env.NODE_ENV === "production") {
    // The state cookie and the session cookie belong to the address the browser used. When the website forwards
    // /api to this API (docs/12), that is the website, so the provider must send people back to the website too.
    // When the browser calls the API directly, API_PUBLIC_URL is legitimately a different address.
    if (new URL(base).origin !== new URL(env.WEB_BASE_URL).origin) {
      warnings.push(
        `API_PUBLIC_URL (${base}) is not the website address (${env.WEB_BASE_URL}). That is right only when browsers call the API directly. If the website forwards /api to this API (the Vercel setup in docs/12), set API_PUBLIC_URL to the website address and register the website's callback addresses with each provider; otherwise sign-in fails with redirect_uri_mismatch or "the sign-in took too long".`,
      );
    }
  }
  return {
    redirects: enabled.map((provider) => ({
      provider,
      redirectUri: redirectUriFor(base, provider),
    })),
    warnings,
  };
}
