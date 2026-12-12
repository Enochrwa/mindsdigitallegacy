import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  LOCALES,
  LOCALE_KEY,
  LOCALE_LABEL,
  needsReviewNotice,
  resolveLocale,
  translate,
} from "./i18n";
import type { Locale } from "./i18n";
import { LocaleCtx, useLocale } from "./locale-context";
import type { LocaleContext } from "./locale-context";

/**
 * The server and the first client render are always English, so markup never depends on this browser. After
 * mount the saved choice (or ?lang=rw) is applied. The choice lives only in this browser.
 */
export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("en");

  useEffect(() => {
    let chosen: Locale | null = null;
    try {
      chosen = resolveLocale(new URLSearchParams(window.location.search).get("lang"));
      chosen ??= resolveLocale(window.localStorage.getItem(LOCALE_KEY));
    } catch {
      /* storage can be blocked; English is the safe default */
    }
    if (chosen !== null) setLocaleState(chosen);
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    try {
      window.localStorage.setItem(LOCALE_KEY, l);
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo<LocaleContext>(
    () => ({ locale, setLocale, t: (key, vars) => translate(locale, key, vars) }),
    [locale, setLocale],
  );
  return <LocaleCtx.Provider value={value}>{children}</LocaleCtx.Provider>;
}

/** Two buttons, one per language. The current one is marked for assistive technology. */
export function LanguageSwitch({ className = "" }: { className?: string }) {
  const { locale, setLocale, t } = useLocale();
  return (
    <div
      role="group"
      aria-label={t("lang.label")}
      className={`flex items-center gap-1 text-xs ${className}`}
    >
      {LOCALES.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={locale === l}
          title={LOCALE_LABEL[l]}
          onClick={() => setLocale(l)}
          className={`rounded px-1.5 py-1 font-semibold uppercase ${locale === l ? "bg-primary text-primary-foreground" : "text-foreground/70 hover:text-primary"}`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}

/** Shown above Kinyarwanda pages until a named native speaker has reviewed the translation. */
export function TranslationNotice() {
  const { locale, t } = useLocale();
  if (!needsReviewNotice(locale)) return null;
  return (
    <p
      role="note"
      className="border-b border-accent/40 bg-accent/10 px-4 py-2 text-center text-xs text-foreground"
    >
      {t("lang.notice")}
    </p>
  );
}
