/**
 * The visitor's cookie choices. Essential cookies (the sign-in session and its security token) are always on and
 * are not a choice. Analytics and marketing default to OFF and stay off until the person turns them on. Nothing
 * on the site sets those cookies yet; any tool added later must check `allows()` first.
 */
const KEY = "mdl_cookie_prefs";

export interface CookiePrefs {
  analytics: boolean;
  marketing: boolean;
  /** ISO time of the last change; null until the person has chosen. */
  updatedAt: string | null;
}

export const DEFAULT_PREFS: CookiePrefs = { analytics: false, marketing: false, updatedAt: null };

export function readPrefs(): CookiePrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<CookiePrefs>;
    return {
      analytics: parsed.analytics === true,
      marketing: parsed.marketing === true,
      updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : null,
    };
  } catch {
    // Storage blocked or corrupt: behave as if nothing optional was allowed.
    return DEFAULT_PREFS;
  }
}

export function savePrefs(choice: Pick<CookiePrefs, "analytics" | "marketing">): CookiePrefs {
  const next: CookiePrefs = { ...choice, updatedAt: new Date().toISOString() };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Not saved, but the choice still applies to this visit through the returned value.
  }
  return next;
}

/** Whether a kind of non-essential cookie may be used. */
export const allows = (kind: "analytics" | "marketing"): boolean => readPrefs()[kind];
