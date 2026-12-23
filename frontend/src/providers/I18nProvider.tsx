import { createContext, ReactNode, useContext, useEffect, useState } from "react";
import { appEnv } from "../config/env";
import { AppLocale, detectBrowserLocale } from "../shared/format/vnd";
import { MESSAGES } from "../shared/i18n/dictionary";

interface I18nContextValue {
  locale: AppLocale;
  setLocale: (next: AppLocale) => void;
  toggleLocale: () => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<AppLocale>(() => {
    try {
      const saved = window.localStorage.getItem("revguard.locale");
      if (saved === "vi" || saved === "en") return saved;
    } catch {
      // Fallback
    }
    detectBrowserLocale(appEnv.VITE_DEFAULT_LOCALE);
    return appEnv.VITE_DEFAULT_LOCALE;
  });

  useEffect(() => {
    document.documentElement.lang = locale;
    try {
      window.localStorage.setItem("revguard.locale", locale);
    } catch {
      // Ignore
    }
  }, [locale]);

  const t = (key: string): string => MESSAGES[locale][key] ?? key;

  return (
    <I18nContext.Provider
      value={{
        locale,
        setLocale: setLocaleState,
        toggleLocale: () => setLocaleState((prev) => (prev === "vi" ? "en" : "vi")),
        t,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error("useI18n must be used inside I18nProvider");
  return ctx;
}
