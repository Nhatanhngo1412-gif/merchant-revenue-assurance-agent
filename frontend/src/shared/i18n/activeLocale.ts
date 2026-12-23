import { appEnv } from "../../config/env";
import type { AppLocale } from "../format/vnd";

/**
 * Reads the active UI locale outside React (API layer, file parsers, errors).
 * Mirrors the persistence key used by I18nProvider.
 */
export function readActiveLocale(): AppLocale {
  try {
    if (typeof window !== "undefined") {
      const saved = window.localStorage.getItem("revguard.locale");
      if (saved === "vi" || saved === "en") return saved;
    }
  } catch {
    // Storage blocked — fall through to build default.
  }
  return appEnv.VITE_DEFAULT_LOCALE;
}

const VIETNAMESE_CHAR_RE = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđĐ]/i;

/** True when the text still carries Vietnamese diacritics (untranslated content). */
export function hasVietnameseText(text: string | null | undefined): boolean {
  return VIETNAMESE_CHAR_RE.test(text ?? "");
}

export function trText(
  vi: string,
  en: string,
  locale: AppLocale = readActiveLocale(),
): string {
  return locale === "vi" ? vi : en;
}
