"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { dictionary, type Dictionary } from "@/lib/i18n/dictionary";
import {
  LOCALE_STORAGE_KEY, localeCookie, parseLocale, readLocaleFromCookieHeader, type Locale,
} from "@/lib/i18n/locale";

type I18nValue = {
  locale: Locale;
  t: Dictionary;
  setLocale: (next: Locale) => Promise<void>;
  /** null until a signed-in save is attempted. False means the profile column was not updated. */
  profileSynced: boolean | null;
};

const I18nContext = createContext<I18nValue | null>(null);

function writeCookie(locale: Locale) {
  const secure = window.location.protocol === "https:";
  document.cookie = localeCookie(locale, secure);
}

export function I18nProvider({
  initialLocale, userId = null, children,
}: {
  initialLocale: Locale;
  userId?: string | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [locale, setLocaleState] = useState<Locale>(initialLocale);
  const [profileSynced, setProfileSynced] = useState<boolean | null>(null);

  const setLocale = useCallback(async (next: Locale) => {
    setLocaleState(next);
    writeCookie(next);
    try { window.localStorage.setItem(LOCALE_STORAGE_KEY, next); } catch { /* private mode */ }
    const id = userId;
    if (id || process.env.NEXT_PUBLIC_SUPABASE_URL) {
      try {
        const db = createClient();
        const user = id ? { id } : (await db.auth.getUser()).data.user;
        if (user) {
          const { error } = await db.from("profiles").update({ locale: next }).eq("id", user.id);
          setProfileSynced(!error);
        }
      } catch { setProfileSynced(false); }
    }
    router.refresh();
  }, [router, userId]);

  useEffect(() => {
    const cookie = readLocaleFromCookieHeader(document.cookie);
    let stored: Locale | null = null;
    try { stored = parseLocale(window.localStorage.getItem(LOCALE_STORAGE_KEY)); } catch { /* ignore */ }
    if (!cookie && stored && stored !== locale) {
      const next = stored;
      const id = window.setTimeout(() => { void setLocale(next); }, 0);
      return () => window.clearTimeout(id);
    }
    try { window.localStorage.setItem(LOCALE_STORAGE_KEY, locale); } catch { /* ignore */ }
    if (cookie && cookie !== locale) {
      writeCookie(locale);
      router.refresh();
    } else if (!cookie) {
      writeCookie(locale);
    }
  }, [locale, router, setLocale]);

  const value = useMemo<I18nValue>(() => ({
    locale, t: dictionary[locale], setLocale, profileSynced,
  }), [locale, profileSynced, setLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nValue {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside I18nProvider");
  return value;
}

/** Applies the signed-in profile language when this device's cookie is different. */
export function LocaleBridge({ locale }: { locale: Locale }) {
  const { locale: current, setLocale } = useI18n();
  useEffect(() => {
    if (locale === current) return;
    const id = window.setTimeout(() => { void setLocale(locale); }, 0);
    return () => window.clearTimeout(id);
  }, [locale, current, setLocale]);
  return null;
}
