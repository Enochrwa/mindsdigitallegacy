/**
 * Security headers for HTML responses (Sprint 2, ADR-0005; reporting added in Sprint 5b).
 *
 * Production builds ENFORCE the policy. Scripts are allowed from this site or with the per-request nonce,
 * never `'unsafe-inline'`. Violations are still reported to the API (`POST /api/v1/csp-report`), which logs a
 * sanitised summary. If the real domain turns out to need something the policy blocks, build with
 * VITE_CSP_ENFORCE=false to fall back to report-only while it is fixed. The dev server only reports.
 * Styles keep `'unsafe-inline'` because React style attributes need it.
 */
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

export function buildCsp(apiOrigin: string | undefined, nonce?: string): string {
  const api = apiOrigin ? [apiOrigin] : [];
  return [
    "default-src 'self'",
    ["script-src 'self'", ...(nonce ? [`'nonce-${nonce}'`] : [])].join(" "),
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    // The API serves profile photos, so its origin must be allowed when it is a separate one.
    ["img-src 'self' https://i.ytimg.com data:", ...api].join(" "),
    "frame-src https://www.youtube-nocookie.com",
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
