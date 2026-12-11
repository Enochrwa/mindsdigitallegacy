/**
 * Security headers for HTML responses (Sprint 2, ADR-0005; reporting added in Sprint 5b).
 *
 * Production builds ENFORCE the policy. Scripts are allowed from this site or with the per-request nonce,
 * never `'unsafe-inline'`. Violations are still reported to the API (`POST /api/v1/csp-report`), which logs a
 * sanitised summary. If the real domain turns out to need something the policy blocks, build with
 * VITE_CSP_ENFORCE=false to fall back to report-only while it is fixed. The dev server only reports.
 * Styles keep `'unsafe-inline'` because React style attributes need it.
 */
import { TURNSTILE_ORIGIN, TURNSTILE_SITE_KEY } from "./turnstile";

export const REPORT_PATH = "/api/v1/csp-report";

export function isEnforcing(
  flag: string | undefined = import.meta.env?.["VITE_CSP_ENFORCE"] as string | undefined,
  production: boolean = Boolean(import.meta.env?.PROD),
): boolean {
  if (flag === "true") return true;
  return flag !== "false" && production;
}

/** A fresh value for every page: 128 random bits. */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

/**
 * Where uploaded lesson videos are served from: the private R2 bucket's S3 address, for example
 * https://<account>.r2.cloudflarestorage.com. Set VITE_MEDIA_ORIGIN at build time. Anything that is not a plain
 * https origin is ignored, so a typo cannot loosen the policy.
 */
export function mediaOriginFrom(
  value: string | undefined = import.meta.env?.["VITE_MEDIA_ORIGIN"] as string | undefined,
): string | undefined {
  return value !== undefined && /^https:\/\/[a-z0-9.-]+(:\d{1,5})?$/i.test(value.trim())
    ? value.trim()
    : undefined;
}

export function buildCsp(
  apiOrigin: string | undefined,
  nonce?: string,
  mediaOrigin: string | undefined = mediaOriginFrom(),
  humanCheck: boolean = TURNSTILE_SITE_KEY !== "",
): string {
  const api = apiOrigin ? [apiOrigin] : [];
  // Turnstile (ADR-0016) loads one script and draws its widget in an iframe, both from Cloudflare.
  const turnstile = humanCheck ? [TURNSTILE_ORIGIN] : [];
  return [
    "default-src 'self'",
    ["script-src 'self'", ...(nonce ? [`'nonce-${nonce}'`] : []), ...turnstile].join(" "),
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    // The API serves profile photos, so its origin must be allowed when it is a separate one.
    ["img-src 'self' https://i.ytimg.com data:", ...api].join(" "),
    ["frame-src https://www.youtube-nocookie.com", ...turnstile].join(" "),
    // Uploaded lesson videos play from short-lived links on the media bucket (ADR-0010).
    ["media-src 'self'", ...(mediaOrigin ? [mediaOrigin] : [])].join(" "),
    ["connect-src 'self'", ...api].join(" "),
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    // `report-uri` for browsers without the Reporting API; `report-to` for those with it.
    // Same-origin (empty apiOrigin) when the site forwards /api to the API: the path alone is correct then.
    `report-uri ${apiOrigin ?? ""}${REPORT_PATH}`,
    "report-to csp",
  ].join("; ");
}

export function securityHeaders(
  apiOrigin: string | undefined,
  enforce: boolean = isEnforcing(),
  nonce?: string,
): Record<string, string> {
  return {
    [enforce ? "Content-Security-Policy" : "Content-Security-Policy-Report-Only"]: buildCsp(
      apiOrigin,
      nonce,
    ),
    "Reporting-Endpoints": `csp="${apiOrigin ?? ""}${REPORT_PATH}"`,
    // Not "no-referrer": the YouTube embed needs an origin. Token pages set a stricter meta policy themselves.
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
    // Ignored over plain HTTP, so local development is unaffected.
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  };
}
