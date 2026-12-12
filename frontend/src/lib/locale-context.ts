import { createContext, useContext } from "react";
import { translate } from "./i18n";
import type { Locale, MessageKey } from "./i18n";

export interface LocaleContext {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: (key: MessageKey, vars?: Record<string, string>) => string;
}

export const LocaleCtx = createContext<LocaleContext>({
  locale: "en",
  setLocale: () => undefined,
  t: (key, vars) => translate("en", key, vars),
});

/** Maps a menu path to its label key. Anything not listed keeps its English label. */
export const NAV_KEY: Record<string, MessageKey> = {
  "/about": "nav.about",
  "/services": "nav.services",
  "/sectors": "nav.sectors",
  "/academy": "nav.academy",
  "/courses": "nav.courses",
  "/internships": "nav.internships",
  "/corporate": "nav.corporate",
  "/portfolio": "nav.portfolio",
  "/careers": "nav.careers",
  "/contact": "nav.contactUs",
};

export const useLocale = (): LocaleContext => useContext(LocaleCtx);

/** Label for a menu link: the translation when one exists and the language is not English. */
export function useNavLabel(): (to: string, english: string) => string {
  const { locale, t } = useLocale();
  return (to, english) => {
    const key = NAV_KEY[to];
    return locale === "en" || key === undefined ? english : t(key);
  };
}
