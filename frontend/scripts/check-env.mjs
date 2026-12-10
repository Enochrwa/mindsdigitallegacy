// Runs before every build (npm "prebuild"). Stops a production build that would deploy a site that cannot work,
// and says plainly which mode and API setup this build has. Pure function `checkEnv` is unit-tested.
import { pathToFileURL } from "node:url";

const LOCAL = /(^|\/\/|@)(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1?\])(:|\/|$)/i;

/**
 * @param {Record<string, string | undefined>} env
 * @returns {{ errors: string[]; warnings: string[]; summary: string }}
 */
export function checkEnv(env) {
  const errors = [];
  const warnings = [];
  const apiBase = (env["VITE_API_BASE_URL"] ?? "").trim();
  const proxy = (env["API_PROXY_TARGET"] ?? "").trim();
  const onVercel = env["VERCEL"] === "1" || env["VERCEL"] === "true";
  const vercelEnv = env["VERCEL_ENV"]; // production | preview | development
  // Cloudflare Workers Builds (a Worker connected to a Git repository) sets WORKERS_CI=1 on every build.
  const onWorkersBuilds = env["WORKERS_CI"] === "1" || env["WORKERS_CI"] === "true";
  const production =
    vercelEnv === "production" ||
    (vercelEnv === undefined && (env["NODE_ENV"] === "production" || onWorkersBuilds));
  const mode = onVercel
    ? `vercel ${vercelEnv ?? "build"}`
    : onWorkersBuilds
      ? `cloudflare workers builds${env["WORKERS_CI_BRANCH"] ? ` (${env["WORKERS_CI_BRANCH"]})` : ""}`
      : production
        ? "production"
        : "development/ci";

  if (proxy !== "") {
    if (!/^https:\/\/[^/\s]+$/i.test(proxy)) {
      errors.push(
        `API_PROXY_TARGET must be an https address with no path or trailing slash, for example https://api.example.com (got "${proxy}").`,
      );
    } else if (LOCAL.test(proxy)) {
      errors.push(
        `API_PROXY_TARGET points at this computer ("${proxy}"). A deployed site cannot reach it.`,
      );
    }
  }
  if (apiBase !== "" && proxy !== "") {
    errors.push(
      "Set either VITE_API_BASE_URL (browser talks to the API directly) or API_PROXY_TARGET (the site forwards /api to the API), not both.",
    );
  }
  if (production && apiBase !== "" && LOCAL.test(apiBase)) {
    errors.push(
      `VITE_API_BASE_URL points at this computer ("${apiBase}") in a production build. Remove it, or set it to the public API address.`,
    );
  }
  if (production && apiBase !== "" && !LOCAL.test(apiBase)) {
    warnings.push(
      "VITE_API_BASE_URL is an absolute address: the session cookie is then set by another site and many browsers block it. Prefer API_PROXY_TARGET.",
    );
  }
  if (onVercel && apiBase === "" && proxy === "") {
    errors.push(
      "Neither API_PROXY_TARGET nor VITE_API_BASE_URL is set. On Vercel the site would call /api/v1 and get 404. Set API_PROXY_TARGET to the API address (for example https://mindsdigitallegacyserver.onrender.com).",
    );
  }
  if (onWorkersBuilds && apiBase === "" && proxy === "") {
    errors.push(
      "Neither API_PROXY_TARGET nor VITE_API_BASE_URL is set. On Cloudflare the site would call /api/v1 and get 404. Add API_PROXY_TARGET as a BUILD variable (Worker > Settings > Build > Variables and secrets), not a runtime variable: it is read when the site is built.",
    );
  }

  // Link previews need absolute image addresses, so they need to know the public address of the site.
  const siteUrl = (env["VITE_SITE_URL"] ?? "").trim();
  if (siteUrl !== "") {
    if (!/^https:\/\/[^/\s]+$/i.test(siteUrl) && !LOCAL.test(siteUrl)) {
      errors.push(
        `VITE_SITE_URL must be the public https address with no path or trailing slash, for example https://mdl.rw (got "${siteUrl}").`,
      );
    } else if (production && LOCAL.test(siteUrl)) {
      errors.push(`VITE_SITE_URL points at this computer ("${siteUrl}") in a production build.`);
    }
  } else if (production) {
    warnings.push(
      "VITE_SITE_URL is not set: shared links will show no preview image. Set it to the public https address of the site.",
    );
  }

  // Old addresses that should send visitors to the custom domain (src/lib/canonical-host.ts, docs/12 section 14).
  const legacy = (env["VITE_LEGACY_HOSTS"] ?? "")
    .split(",")
    .map((h) => h.trim())
    .filter((h) => h !== "");
  if (legacy.length > 0) {
    const bad = legacy.filter((h) => !/^[a-z0-9.-]+(:\d{1,5})?$/i.test(h));
    if (bad.length > 0) {
      errors.push(
        `VITE_LEGACY_HOSTS must be host names only, comma separated, no https:// or path (got "${bad.join(", ")}").`,
      );
    }
    if (siteUrl === "") {
      warnings.push(
        "VITE_LEGACY_HOSTS is set but VITE_SITE_URL is not, so nobody is redirected. Set VITE_SITE_URL to the custom domain.",
      );
    }
  }

  const api =
    proxy !== ""
      ? `proxied to ${proxy}`
      : apiBase !== ""
        ? `direct to ${apiBase}`
        : "same origin (no proxy configured)";
  return { errors, warnings, summary: `mode: ${mode}; API: ${api}` };
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { errors, warnings, summary } = checkEnv(process.env);
  console.log(`[check-env] ${summary}`);
  for (const w of warnings) console.warn(`[check-env] WARNING: ${w}`);
  for (const e of errors) console.error(`[check-env] ERROR: ${e}`);
  if (errors.length > 0) {
    console.error(
      "[check-env] Build stopped. Fix the settings above (Vercel: Project > Settings > Environment Variables; Cloudflare: Worker > Settings > Build > Variables and secrets).",
    );
    process.exit(1);
  }
}
