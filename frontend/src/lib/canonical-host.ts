/**
 * One public address for the website (custom domain mindsdigitallegacy.co.rw, docs/12 section 14).
 *
 * Sign-in only works on the address the API knows (WEB_BASE_URL / API_PUBLIC_URL / CORS_ORIGINS on Render): the
 * session and sign-in cookies belong to the address the browser used, and the sign-in providers send people back
 * to one registered address. So visitors who arrive on an old address (the workers.dev or vercel.app name, or
 * `www.`) are sent to the same page on the custom domain before anything else happens.
 *
 * Only hosts listed in VITE_LEGACY_HOSTS (comma separated, build time) and `www.<site host>` are redirected, so
 * Vercel preview addresses and local development are never touched. `/api/...` is never redirected: it is the
 * forwarder to the API and must answer on whatever address it was called.
 */
export function canonicalRedirect(
  requestUrl: string,
  siteUrl: string | undefined,
  legacyHosts: string | undefined,
): string | undefined {
  const site = (siteUrl ?? "").trim().replace(/\/+$/, "");
  if (!/^https:\/\/[^/\s]+$/i.test(site)) return undefined;
  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return undefined;
  }
  if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return undefined;

  const siteHost = new URL(site).host.toLowerCase();
  const host = url.host.toLowerCase();
  if (host === siteHost) return undefined;

  const legacy = new Set(
    (legacyHosts ?? "")
      .split(",")
      .map((h) => h.trim().toLowerCase())
      .filter((h) => h !== ""),
  );
  legacy.add(`www.${siteHost}`);
  if (!legacy.has(host)) return undefined;

  return `${site}${url.pathname}${url.search}`;
}
