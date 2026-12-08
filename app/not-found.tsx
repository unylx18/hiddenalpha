import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/site-footer";
import { dictionary } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/i18n/server";

export default async function NotFound() {
  const t = dictionary[await getLocale()].notFound;
  return <div className="flex min-h-screen flex-col bg-[var(--ha-bg)] text-[var(--ha-ink)]">
    <SiteHeader/>
    <main className="mx-auto flex max-w-xl flex-1 flex-col items-center justify-center px-5 py-24 text-center">
      <p className="text-[13px] font-bold uppercase tracking-[.2em] text-[var(--ha-cyan)]">404</p>
      <h1 className="mt-3 text-[30px] font-bold tracking-tight">{t.title}</h1>
      <p className="mt-3 text-[14px] leading-6 text-[var(--ha-muted)]">{t.body}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Link href="/" className="ha-btn-primary">{t.home}</Link>
        <Link href="/terminal" className="ha-btn-ghost">{t.terminal}</Link>
      </div>
    </main>
    <SiteFooter/>
  </div>;
}
