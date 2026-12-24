import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site-footer";
import { EquityCurve, LiveNote, SignalTable, Stats, journeyOf, type Usd } from "@/components/track-record/record-parts";
import { JOURNEY } from "@/lib/trading/v2/stake";
import { getPublicStrategyRecord } from "@/lib/trading/v2/strategy-history";
import { formatJourneyCapital, formatJourneyRisk } from "@/lib/i18n/capital";
import { dictionary } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = dictionary[await getLocale()].track;
  return { title: t.metaTitle, description: t.metaDescription };
}
/** Always read the database. A cached page was able to keep saying "0 sinyal selesai" after closes had already landed. */
export const dynamic = "force-dynamic";

export default async function TrackRecordPage() {
  const locale = await getLocale();
  const t = dictionary[locale];
  const book = await getPublicStrategyRecord();
  const rows = book?.crypto ?? null;
  const goldRows = book?.gold ?? [];
  const archive = book?.archive ?? [];
  // Gold runs its own $30,000 journey so it never changes the crypto numbers.
  const jg = journeyOf(goldRows);
  const usdGold: Usd = r => jg.byId.get(r.id) ?? 0;
  const j = journeyOf(rows ?? []), ja = journeyOf(archive);
  const usd: Usd = r => j.byId.get(r.id) ?? 0;
  const usdArchive: Usd = r => ja.byId.get(r.id) ?? 0;
  const capital = formatJourneyCapital(locale);
  const risk = formatJourneyRisk(locale, JOURNEY.riskPct);

  return <div className="min-h-screen bg-[var(--ha-bg)] text-[var(--ha-ink)]">
    <SiteHeader/>
    <main className="mx-auto max-w-6xl px-4 py-8 md:px-5 md:py-12">
      <h1 className="text-[26px] font-bold tracking-tight md:text-[30px]">{t.track.title}</h1>
      <p className="mt-2 max-w-3xl text-[14px] leading-6 text-[var(--ha-muted)]">{t.track.lede}</p>

      {rows === null ? <p className="mt-8 rounded-xl border border-dashed border-[var(--ha-line-strong)] p-6 text-center text-[13px] text-[var(--ha-muted)]">{t.track.unavailable}</p> : <>
        <Stats rows={rows} usd={usd} t={t}/>
        <LiveNote rows={rows} t={t} locale={locale}/>
        <div className="mt-5"><EquityCurve rows={rows} t={t} locale={locale}/></div>
        <section className="mt-10">
          <h2 className="text-[18px] font-bold">Crypto <span className="text-[13px] font-normal text-[var(--ha-faint)]">· {t.track.closedCount(rows.length)}</span></h2>
          {rows.length ? <SignalTable rows={rows} usd={usd} t={t} locale={locale}/>
            : <p className="mt-3 rounded-xl border border-dashed border-[var(--ha-line-strong)] p-5 text-center text-[13px] text-[var(--ha-muted)]">{t.track.noneInCategory}</p>}
        </section>

        <section className="mt-12 border-t border-[var(--ha-line)] pt-10">
          <h2 className="text-[22px] font-bold">Gold XAU <span className="text-[13px] font-normal text-[var(--ha-faint)]">· XAUUSDT · {t.track.closedCount(goldRows.length)}</span></h2>
          <p className="mt-1 text-[13px] text-[var(--ha-muted)]">{t.track.separateJourney(capital, risk)}</p>
          {goldRows.length ? <><Stats rows={goldRows} usd={usdGold} t={t}/><LiveNote rows={goldRows} t={t} locale={locale}/><div className="mt-5"><EquityCurve rows={goldRows} t={t} locale={locale} id="trg"/></div></>
            : <p className="mt-3 rounded-xl border border-dashed border-[var(--ha-line-strong)] p-5 text-center text-[13px] text-[var(--ha-muted)]">{t.track.noneInCategory}</p>}
          {goldRows.length > 0 && <SignalTable rows={goldRows} usd={usdGold} t={t} locale={locale}/>}
        </section>
        <p className="mt-4 text-[11px] leading-5 text-[var(--ha-faint)]">{t.capital.referenceNote(capital, risk)}</p>

        {archive.length > 0 && <details className="mt-10 rounded-xl border border-[var(--ha-line)] p-5">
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
