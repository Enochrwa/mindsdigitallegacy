/**
 * A short, friendly label for a browser, such as "Chrome on Windows". Built from the user agent at sign-in so
 * the raw (long, fingerprint-like) string is never stored or shown. Unknown agents become "Unknown device".
 */
export function describeDevice(userAgent: string | undefined): string {
  const ua = (userAgent ?? "").replace(/[^\x20-\x7e]/g, "").slice(0, 400);
  if (ua === "") return "Unknown device";

  let browser = "Browser";
  if (/\b(Edg|EdgA|EdgiOS)\//.test(ua)) browser = "Edge";
  else if (/\bOPR\/|\bOpera\b/.test(ua)) browser = "Opera";
  else if (/\bSamsungBrowser\//.test(ua)) browser = "Samsung Internet";
  else if (/\b(Firefox|FxiOS)\//.test(ua)) browser = "Firefox";
  else if (/\b(Chrome|CriOS)\//.test(ua)) browser = "Chrome";
  else if (/\bSafari\//.test(ua) && /\bVersion\//.test(ua)) browser = "Safari";
  else if (/^(curl|node|python|okhttp|axios)/i.test(ua)) browser = "Script";

  let os = "";
  if (/\bAndroid\b/.test(ua)) os = "Android";
  else if (/\b(iPhone|iPad|iPod)\b/.test(ua)) os = "iOS";
  else if (/\bWindows\b/.test(ua)) os = "Windows";
  else if (/\bCrOS\b/.test(ua)) os = "ChromeOS";
  else if (/\bMac OS X\b|\bMacintosh\b/.test(ua)) os = "macOS";
  else if (/\bLinux\b|\bX11\b/.test(ua)) os = "Linux";

  if (browser === "Browser" && os === "") return "Unknown device";
  return os === "" ? browser : `${browser} on ${os}`;
}

/** Country hints some hosting platforms add to a request. Display-only, so a forged one only misleads its sender. */
const COUNTRY_HEADERS = [
  "cf-ipcountry",
  "x-vercel-ip-country",
  "cloudfront-viewer-country",
] as const;

export function placeOf(
  headers: Record<string, string | string[] | undefined>,
): string | undefined {
  for (const name of COUNTRY_HEADERS) {
    const raw = headers[name];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (value !== undefined && /^[A-Za-z]{2}$/.test(value) && value.toUpperCase() !== "XX") {
      return value.toUpperCase();
    }
  }
  return undefined;
}
