import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site-footer";
import { EquityCurve, SignalTable, Stats, journeyOf, type Usd } from "@/components/track-record/record-parts";
import { SIM_WINDOW } from "@/lib/sim-record";
import { JOURNEY } from "@/lib/trading/v2/stake";
import { getPublicStrategyRecord } from "@/lib/trading/v2/strategy-history";
import { formatJourneyCapital, formatJourneyRisk } from "@/lib/i18n/capital";
import { dictionary } from "@/lib/i18n/dictionary";
import { localeTag } from "@/lib/i18n/locale";
import { getLocale } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = dictionary[await getLocale()].track;
  return { title: t.metaTitle, description: t.metaDescription };
}
/** Always read the database. A cached page was able to keep saying "0 sinyal selesai" after closes had already landed. */
export const dynamic = "force-dynamic";

const PAGE = 50;
type Tab = "crypto" | "gold";
const tabHref = (tab: Tab, show = PAGE) => {
  const q = new URLSearchParams();
  if (tab === "gold") q.set("tab", tab);
  if (show > PAGE) q.set("show", String(show));
  return "/track-record" + (q.size ? `?${q}` : "");
};

export default async function TrackRecordPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[]; show?: string | string[] }> }) {
  const params = await searchParams;
  const tab: Tab = params.tab === "gold" ? "gold" : "crypto";
  const show = Math.max(PAGE, Math.min(100_000, Math.floor(Number(params.show)) || PAGE));
  const locale = await getLocale();
  const t = dictionary[locale];
  const book = await getPublicStrategyRecord();
  const archive = book?.archive ?? [];
  // Gold runs its own $30,000 journey so it never changes the crypto numbers.
  const rows = book ? (tab === "gold" ? book.gold : book.crypto) : null;
  const j = journeyOf(rows ?? []), ja = journeyOf(archive);
  const usd: Usd = r => j.byId.get(r.id) ?? 0;
  const usdArchive: Usd = r => ja.byId.get(r.id) ?? 0;
  const capital = formatJourneyCapital(locale);
  const risk = formatJourneyRisk(locale, JOURNEY.riskPct);
  const day = (iso: string) => new Date(iso).toLocaleDateString(localeTag(locale), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

  return <div className="min-h-screen bg-[var(--ha-bg)] text-[var(--ha-ink)]">
    <SiteHeader/>
    <main className="mx-auto max-w-6xl px-4 py-8 md:px-5 md:py-12">
      <h1 className="text-[26px] font-bold tracking-tight md:text-[30px]">{t.track.title}</h1>
      <p className="mt-2 max-w-3xl text-[14px] leading-6 text-[var(--ha-muted)]">{t.track.lede}</p>

      {rows === null ? <p className="mt-8 rounded-xl border border-dashed border-[var(--ha-line-strong)] p-6 text-center text-[13px] text-[var(--ha-muted)]">{t.track.unavailable}</p> : <>
        <nav aria-label={t.signal.categories} className="mt-6 flex gap-1 border-b border-[var(--ha-line)]">
          {([["crypto", "Crypto", book!.crypto.length], ["gold", "Gold XAU", book!.gold.length]] as const).map(([id, name, count]) =>
            <Link key={id} href={tabHref(id)} scroll={false} aria-current={tab === id ? "page" : undefined}
              className={"border-b-2 px-4 py-3 text-[15px] font-semibold transition " + (tab === id ? "border-[var(--ha-cyan)] text-[var(--ha-ink)]" : "border-transparent text-[var(--ha-faint)] hover:text-[var(--ha-muted)]")}>
              {name} <span className="ml-1 text-[12px] font-normal tabular-nums text-[var(--ha-faint)]">{count}</span>
            </Link>)}
        </nav>
        {tab === "gold" && <p className="mt-4 text-[13px] text-[var(--ha-muted)]">{t.track.separateJourney(capital, risk)}</p>}
        <p className="mt-4 rounded-lg border border-[var(--ha-line-strong)] px-4 py-3 text-[13px] leading-6">{t.track.simNote(day(SIM_WINDOW[tab].from), day(SIM_WINDOW[tab].to))}</p>
        {rows.length ? <>
          <Stats rows={rows} usd={usd} t={t}/>
          <div className="mt-5"><EquityCurve rows={rows} t={t} locale={locale}/></div>
          <SignalTable rows={rows.slice(0, show)} usd={usd} t={t} locale={locale}/>
          <div className="mt-4 flex flex-col items-center gap-3">
            <p className="text-[12px] tabular-nums text-[var(--ha-faint)]">{t.track.shown(Math.min(show, rows.length), rows.length)}</p>
            {rows.length > show && <Link href={tabHref(tab, show + PAGE)} scroll={false} className="ha-btn-ghost">{t.track.showMore(Math.min(PAGE, rows.length - show))}</Link>}
          </div>
        </> : <p className="mt-6 rounded-xl border border-dashed border-[var(--ha-line-strong)] p-5 text-center text-[13px] text-[var(--ha-muted)]">{t.track.noneInCategory}</p>}
        <p className="mt-4 text-[11px] leading-5 text-[var(--ha-faint)]">{t.capital.referenceNote(capital, risk)}</p>

        {tab === "crypto" && archive.length > 0 && <details className="mt-10 rounded-xl border border-[var(--ha-line)] p-5">
          <summary className="cursor-pointer text-[15px] font-semibold">{t.track.archiveSummary(archive.length)}</summary>
          <p className="mt-3 text-[13px] leading-6 text-[var(--ha-muted)]">{t.track.archiveBody}</p>
          <Stats rows={archive} usd={usdArchive} t={t}/>
          <SignalTable rows={archive} usd={usdArchive} t={t} locale={locale}/>
        </details>}
      </>}

      <div className="ha-panel mt-10 flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <h2 className="text-[17px] font-bold">{t.track.nextTitle}</h2>
          <p className="mt-1 text-[13px] text-[var(--ha-muted)]">{t.track.nextBody}</p>
        </div>
        <Link href="/signup" className="ha-btn-primary">{t.track.tryFree} <ArrowRight size={15}/></Link>
      </div>
    </main>
    <SiteFooter/>
  </div>;
}
