/** UI language. Indonesian is the default for Hidden Alpha. */

export const LOCALES = ["id", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "id";

/** Readable by server components and by logged-out public pages. */
export const LOCALE_COOKIE = "ha_locale";
/** Same prefix as the rest of the browser data export. */
export const LOCALE_STORAGE_KEY = "hiddenalpha:locale";
export const LOCALE_MAX_AGE = 60 * 60 * 24 * 365;

export function parseLocale(value: unknown): Locale | null {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  if (v === "id" || v === "id-id" || v === "in" || v === "indonesia") return "id";
  if (v === "en" || v === "en-us" || v === "en-gb" || v === "english") return "en";
  return null;
}

export function localeTag(locale: Locale): string {
  return locale === "id" ? "id-ID" : "en-US";
}

/** Signed-in profile wins, then this browser's cookie, then localStorage, then Indonesian. */
export function resolveLocalePreference(input: {
  profile?: unknown;
  cookie?: unknown;
  storage?: unknown;
} = {}): Locale {
  return parseLocale(input.profile)
    ?? parseLocale(input.cookie)
    ?? parseLocale(input.storage)
    ?? DEFAULT_LOCALE;
}

export function localeCookie(locale: Locale, secure = false): string {
  return [
    `${LOCALE_COOKIE}=${locale}`,
    "Path=/",
    `Max-Age=${LOCALE_MAX_AGE}`,
    "SameSite=Lax",
    secure ? "Secure" : "",
  ].filter(Boolean).join("; ");
}

export function readLocaleFromCookieHeader(header: string | null | undefined): Locale | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    if (trimmed.slice(0, eq) !== LOCALE_COOKIE) continue;
    try { return parseLocale(decodeURIComponent(trimmed.slice(eq + 1))); }
    catch { return parseLocale(trimmed.slice(eq + 1)); }
  }
  return null;
}
