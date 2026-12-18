export type AppLocale = "vi" | "en";

export function detectBrowserLocale(fallback: AppLocale = "vi"): AppLocale {
  if (typeof navigator !== "undefined") {
    const preferred = navigator.languages?.[0] ?? navigator.language ?? "";
    if (preferred.toLowerCase().startsWith("en")) {
      return "en";
    }
  }
  return fallback;
}

export function formatVnd(amount: number, locale: AppLocale = "vi"): string {
  const rounded = Math.trunc(amount);
  const absVal = Math.abs(rounded);
  const sign = rounded < 0 ? "-" : "";
  const formatted = new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-US", {
    maximumFractionDigits: 0,
  }).format(absVal);
  return locale === "vi" ? `${sign}${formatted} ₫` : `${sign}${formatted} VND`;
}

export function formatSignedExposureVnd(amount: number, locale: AppLocale = "vi"): string {
  const rounded = Math.trunc(amount);
  if (rounded === 0) return locale === "vi" ? "0 ₫" : "0 VND";
  const prefix = rounded > 0 ? "+" : "";
  return `${prefix}${formatVnd(rounded, locale)}`;
}
