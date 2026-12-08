"use client";

import { useI18n } from "./provider";
import type { Locale } from "@/lib/i18n/locale";

const ORDER: Locale[] = ["id", "en"];

/** Compact ID / EN control for public headers, or the full Indonesia / English choice. */
export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const { locale, setLocale, t } = useI18n();
  return <div role="group" aria-label={t.language.label} className={compact
    ? "inline-flex rounded-lg border border-[var(--ha-line-strong)] p-0.5 text-[11px] font-bold"
    : "grid grid-cols-2 gap-2"}>
    {ORDER.map(code => {
      const on = locale === code;
      const label = code === "id" ? t.language.indonesia : t.language.english;
      const short = code === "id" ? t.language.idShort : t.language.enShort;
      return <button key={code} type="button" aria-pressed={on} onClick={() => void setLocale(code)}
        className={compact
          ? "rounded-md px-2 py-1 " + (on ? "bg-[var(--ha-cyan)] text-[#03121c]" : "text-[var(--ha-muted)] hover:text-[var(--ha-ink)]")
          : "rounded-xl border px-3 py-3 text-left text-[14px] font-semibold transition " + (on
            ? "border-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)] text-[var(--ha-ink)]"
            : "border-[var(--ha-line)] text-[var(--ha-muted)] hover:border-[var(--ha-line-strong)]")}>
        {compact ? short : label}
      </button>;
    })}
  </div>;
}
