"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useI18n } from "@/components/i18n/provider";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset?: () => void }) {
  const { t } = useI18n();
  useEffect(() => { console.error(error); }, [error]);
  return <main className="flex min-h-screen flex-col items-center justify-center bg-[var(--ha-bg)] px-5 text-center text-[var(--ha-ink)]">
    <p className="text-[13px] font-bold uppercase tracking-[.2em] text-[var(--ha-bear)]">{t.error.kicker}</p>
    <h1 className="mt-3 text-[28px] font-bold tracking-tight">{t.error.title}</h1>
    <p className="mt-3 max-w-md text-[14px] leading-6 text-[var(--ha-muted)]">{t.error.body}{error.digest ? <> {t.error.code} <code className="text-[var(--ha-ink)]">{error.digest}</code></> : null}.</p>
    <div className="mt-6 flex flex-wrap justify-center gap-2">
      {reset && <button onClick={() => reset()} className="ha-btn-primary">{t.error.retry}</button>}
      <Link href="/" className="ha-btn-ghost">{t.error.home}</Link>
    </div>
  </main>;
}
