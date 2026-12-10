import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site-footer";
import { getClosedSignals, type ClosedSignal } from "@/lib/track-record";
import { getSimSignals } from "@/lib/sim-record";
import { EquityCurve, SignalTable, Stats, journeyOf, type Usd } from "@/components/track-record/record-parts";
import { JOURNEY } from "@/lib/trading/v2/stake";
import { CRYPTO_ENGINES, GOLD_ENGINES, isCryptoEngine, isGoldEngine, isRetiredEngine } from "@/lib/trading/v2/signal-feed";
import { formatJourneyCapital, formatJourneyRisk } from "@/lib/i18n/capital";
import { dictionary, type Dictionary } from "@/lib/i18n/dictionary";
import type { Locale } from "@/lib/i18n/locale";
import { getLocale } from "@/lib/i18n/server";
import { engineCopy } from "@/lib/i18n/trade-copy";

export async function generateMetadata(): Promise<Metadata> {
  const t = dictionary[await getLocale()].track;
  return { title: t.metaTitle, description: t.metaDescription };
}
/** Always read the database. A cached page was able to keep saying "0 sinyal selesai" after closes had already landed. */
export const dynamic = "force-dynamic";

const HISTORY_PAGE_SIZE = 50;

function EngineHistory({ engine, rows, usd, t, locale, backtestIds, selected, page }: {
  engine: string; rows: ClosedSignal[]; usd: Usd; t: Dictionary; locale: Locale;
  backtestIds: ReadonlySet<string>; selected?: string; page?: string;
}) {
  const pages = Math.max(1, Math.ceil(rows.length / HISTORY_PAGE_SIZE));
  const parsed = Number(page ?? 1);
  const current = selected === engine && Number.isFinite(parsed) ? Math.max(1, Math.min(pages, Math.floor(parsed))) : 1;
  const first = (current - 1) * HISTORY_PAGE_SIZE;
  const href = (n: number) => `/track-record?engine=${encodeURIComponent(engine)}&page=${n}#history-${engine}`;
  return <>
    <SignalTable rows={rows.slice(first, first + HISTORY_PAGE_SIZE)} usd={usd} t={t} locale={locale} backtestIds={backtestIds}/>
    {pages > 1 && <nav aria-label={locale === "id" ? "Halaman histori engine" : "Engine history pages"} className="mt-2 flex items-center justify-end gap-3 text-[11px] text-[var(--ha-muted)]">
      {current > 1 && <Link href={href(current - 1)} className="rounded border border-[var(--ha-line)] px-2 py-1">←</Link>}
      <span>{first + 1}–{Math.min(first + HISTORY_PAGE_SIZE, rows.length)} / {rows.length.toLocaleString(locale === "id" ? "id-ID" : "en-US")}</span>
      {current < pages && <Link href={href(current + 1)} className="rounded border border-[var(--ha-line)] px-2 py-1">→</Link>}
    </nav>}
  </>;
}

export default async function TrackRecordPage({ searchParams }: { searchParams: Promise<{ engine?: string | string[]; page?: string | string[] }> }) {
  const locale = await getLocale();
  const t = dictionary[locale];
  const params = await searchParams;
  const selected = typeof params.engine === "string" ? params.engine : undefined;
  const page = typeof params.page === "string" ? params.page : undefined;
  const [live, sim] = await Promise.all([getClosedSignals(), getSimSignals()]);
  const backtest = (sim ?? []).filter(r => r.filled_at && r.closed_at && r.result_r !== null);
  const backtestIds = new Set(backtest.map(r => r.id));
  // Combined historical strategy journey; source provenance is kept on every replay row.
  const all = live === null && sim === null ? null : [...(live ?? []), ...backtest]
    .sort((a, b) => Date.parse(b.closed_at ?? b.signal_at) - Date.parse(a.closed_at ?? a.signal_at) || a.id.localeCompare(b.id));
  const rows = all ? all.filter(r => isCryptoEngine(r.engine ?? "alpha-v1")) : null;
  // Gold runs its own $30,000 journey so it never changes the crypto numbers.
  const goldRows = all ? all.filter(r => isGoldEngine(r.engine ?? "")) : [];
  const jg = journeyOf(goldRows);
  const usdGold: Usd = r => jg.byId.get(r.id) ?? 0;
  const archive = all ? all.filter(r => (r.engine ?? "alpha-v1") === "alpha-v1") : [];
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
      <p className="mt-2 text-[12px] leading-5 text-[var(--ha-muted)]">{locale === "id"
        ? "Histori sejak Juni 2026 · Backtest + sinyal live. Statistik dan kurva menunjukkan model strategi gabungan, bukan hasil eksekusi akun broker. Baris backtest ditandai Simulasi."
        : "History since June 2026 · Backtest + live signals. Statistics and curves show a combined strategy model, not broker-account execution results. Backtest rows are marked Simulasi."}</p>
      {(live === null || sim === null) && <p role="alert" className="mt-2 text-[12px] text-[#f5b544]">{locale === "id" ? "Salah satu sumber histori sedang tidak tersedia; statistik mungkin belum lengkap." : "One history source is currently unavailable; statistics may be incomplete."}</p>}
      <div className="mt-6 rounded-xl border border-[var(--ha-line-strong)] bg-[var(--ha-panel-2)] p-5 text-[13px] leading-6 text-[var(--ha-muted)]">
        <b className="text-[var(--ha-ink)]">{t.track.categoriesLead}</b> {[...CRYPTO_ENGINES, ...GOLD_ENGINES].map(id => `${engineCopy(locale, id)?.name ?? id} (${engineCopy(locale, id)?.perDay ?? ""})`).join(", ")}. {t.track.categoriesBody}
      </div>

      {rows === null ? <p className="mt-8 rounded-xl border border-dashed border-[var(--ha-line-strong)] p-6 text-center text-[13px] text-[var(--ha-muted)]">{t.track.unavailable}</p> : <>
        <Stats rows={rows} usd={usd} t={t}/>
        <div className="mt-5"><EquityCurve rows={rows} t={t} locale={locale}/></div>
        {CRYPTO_ENGINES.map(id => {
          const mine = rows.filter(r => r.engine === id);
          const engine = engineCopy(locale, id);
          return <section key={id} id={`history-${id}`} className="mt-10 scroll-mt-6">
            <h2 className="text-[18px] font-bold">{engine?.name} <span className="text-[13px] font-normal text-[var(--ha-faint)]">· {engine?.tf} · {t.track.closedCount(mine.length)}{isRetiredEngine(id) ? ` · ${t.track.retired}` : ""}</span></h2>
            <p className="mt-1 text-[13px] text-[var(--ha-muted)]">{engine?.style}</p>
            {mine.length ? <><Stats rows={mine} usd={usd} t={t}/><EngineHistory engine={id} rows={mine} usd={usd} t={t} locale={locale} backtestIds={backtestIds} selected={selected} page={page}/></>
              : <p className="mt-3 rounded-xl border border-dashed border-[var(--ha-line-strong)] p-5 text-center text-[13px] text-[var(--ha-muted)]">{t.track.noneInCategory}</p>}
          </section>;
        })}
        <p className="mt-4 text-[11px] leading-5 text-[var(--ha-faint)]">{t.capital.journeyNote(capital, risk)}</p>

        <section className="mt-12 border-t border-[var(--ha-line)] pt-10">
          <h2 className="text-[22px] font-bold">Gold XAU <span className="text-[13px] font-normal text-[var(--ha-faint)]">· XAUUSDT · {t.track.closedCount(goldRows.length)}</span></h2>
          <p className="mt-1 text-[13px] text-[var(--ha-muted)]">Journey terpisah, mulai {capital}, risiko {risk}% per sinyal.</p>
        <Link href="/track-record/simulasi" className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-dashed border-[#f5b544] bg-[rgba(245,181,68,.06)] p-4 text-[13px] hover:bg-[rgba(245,181,68,.1)]">
          <span><b className="text-[#f5b544]">{t.sim.linkTitle}</b> <span className="text-[var(--ha-muted)]">{t.sim.linkBody}</span></span>
          <ArrowRight size={15} className="shrink-0 text-[#f5b544]"/>
        </Link>
          {goldRows.length ? <><Stats rows={goldRows} usd={usdGold} t={t}/><div className="mt-5"><EquityCurve rows={goldRows} t={t} locale={locale} id="trg"/></div></>
            : <p className="mt-3 rounded-xl border border-dashed border-[var(--ha-line-strong)] p-5 text-center text-[13px] text-[var(--ha-muted)]">{t.track.noneInCategory}</p>}
          {GOLD_ENGINES.map(id => {
            const mine = goldRows.filter(r => r.engine === id);
            const engine = engineCopy(locale, id);
            return mine.length ? <section key={id} id={`history-${id}`} className="mt-8 scroll-mt-6">
              <h3 className="text-[16px] font-bold">{engine?.name} <span className="text-[13px] font-normal text-[var(--ha-faint)]">· {engine?.tf} · {t.track.closedCount(mine.length)}{isRetiredEngine(id) ? ` · ${t.track.retired}` : ""}</span></h3>
              <p className="mt-1 text-[13px] text-[var(--ha-muted)]">{engine?.style}</p>
              <Stats rows={mine} usd={usdGold} t={t}/><EngineHistory engine={id} rows={mine} usd={usdGold} t={t} locale={locale} backtestIds={backtestIds} selected={selected} page={page}/>
            </section> : null;
          })}
        </section>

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
