import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site-footer";
import { getClosedSignals, type ClosedSignal } from "@/lib/track-record";
import { getSimSignals, SIM_WINDOW } from "@/lib/sim-record";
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

/** Historical replay is display-only: never pass it to live stats or the live ledger. */
function HistoricalMarket({ title, rows, engines, window, locale, t, curveId }: {
  title: string; rows: ClosedSignal[]; engines: readonly string[];
  window: { from: string; to: string }; locale: Locale; t: Dictionary; curveId: string;
}) {
  const j = journeyOf(rows);
  const usd: Usd = r => j.byId.get(r.id) ?? 0;
  return <section className="mt-6 rounded-xl border border-[#f5b544]/40 p-4 md:p-5">
    <h3 className="text-[16px] font-bold">{title} <span className="ml-2 rounded border border-[#f5b544] px-2 py-0.5 text-[10px] uppercase text-[#f5b544]">{locale === "id" ? "Backtest / simulasi" : "Backtest / simulated"}</span></h3>
    <p className="mt-1 text-[12px] text-[var(--ha-muted)]">{window.from} → {window.to} · {t.track.closedCount(rows.length)}</p>
    {rows.length ? <><Stats rows={rows} usd={usd} t={t}/><div className="mt-5"><EquityCurve rows={rows} t={t} locale={locale} id={curveId} sim/></div></> : <p className="mt-3 text-[13px] text-[var(--ha-muted)]">{t.track.noneInCategory}</p>}
    {engines.map(id => {
      const mine = rows.filter(r => r.engine === id);
      if (!mine.length) return null;
      return <details key={id} className="mt-4 rounded-lg border border-[var(--ha-line)] p-3">
        <summary className="cursor-pointer text-[13px] font-semibold">{engineCopy(locale, id)?.name ?? id} · {t.track.closedCount(mine.length)}{isRetiredEngine(id) ? ` · ${t.track.retired}` : ""}</summary>
        <Stats rows={mine} usd={usd} t={t}/>
        <SignalTable rows={mine} usd={usd} t={t} locale={locale} sim limit={20}/>
      </details>;
    })}
  </section>;
}

export default async function TrackRecordPage() {
  const locale = await getLocale();
  const t = dictionary[locale];
  const [all, simulated] = await Promise.all([getClosedSignals(), getSimSignals()]);
  // Include retired engines as well, so unsuccessful historical strategies are not hidden.
  const historical = simulated?.filter(r => r.filled_at && r.closed_at && r.result_r !== null) ?? [];
  const historyCrypto = historical.filter(r => isCryptoEngine(r.engine ?? ""));
  const historyGold = historical.filter(r => isGoldEngine(r.engine ?? ""));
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
      <div className="mt-6 rounded-xl border border-[var(--ha-line-strong)] bg-[var(--ha-panel-2)] p-5 text-[13px] leading-6 text-[var(--ha-muted)]">
        <b className="text-[var(--ha-ink)]">{t.track.categoriesLead}</b> {[...CRYPTO_ENGINES, ...GOLD_ENGINES].map(id => `${engineCopy(locale, id)?.name ?? id} (${engineCopy(locale, id)?.perDay ?? ""})`).join(", ")}. {t.track.categoriesBody}
      </div>

      <section className="mt-8">
        <h2 className="text-[22px] font-bold">{locale === "id" ? "Histori strategi · sejak Juni 2026" : "Strategy history · since June 2026"}</h2>
        <p className="mt-2 text-[13px] leading-6 text-[var(--ha-muted)]">{locale === "id"
          ? "Fase 1: backtest enam bulan pada candle historis, termasuk engine yang kemudian dihentikan. Fase 2: sinyal live sejak peluncuran masing-masing market. Hasil replay dihitung kemudian dan bukan transaksi yang benar-benar dieksekusi; statistik serta kurva modal tiap fase dihitung terpisah."
          : "Phase 1: six-month replay on historical candles, including engines later retired. Phase 2: live signals since each market launched. Replay results were computed retrospectively, not actual executed trades; statistics and equity curves for each phase are calculated separately."}</p>
        {simulated === null ? <p className="mt-4 text-[13px] text-[var(--ha-muted)]">{t.sim.unavailable}</p> : <>
          <HistoricalMarket title="Crypto" rows={historyCrypto} engines={CRYPTO_ENGINES} window={SIM_WINDOW.crypto} locale={locale} t={t} curveId="history-crypto"/>
          <HistoricalMarket title="Gold XAU" rows={historyGold} engines={GOLD_ENGINES} window={SIM_WINDOW.gold} locale={locale} t={t} curveId="history-gold"/>
          <p className="mt-3 text-[11px] leading-5 text-[var(--ha-faint)]">{t.sim.warnBody} {t.capital.journeyNote(capital, risk)}</p>
        </>}
      </section>
      <section className="mt-10 border-t border-[var(--ha-line)] pt-8">
        <h2 className="text-[22px] font-bold text-[var(--ha-bull)]">{locale === "id" ? "Fase 2 · Track record sinyal live" : "Phase 2 · Live signal track record"}</h2>
        <p className="mt-1 text-[13px] leading-6 text-[var(--ha-muted)]">{locale === "id" ? "Crypto sejak 3 Desember 2026; Gold sejak 9 Desember 2026. Hasil sinyal yang dipublikasikan saat market berjalan, bukan bukti eksekusi di akun broker." : "Crypto since December 3, 2026; Gold since December 9, 2026. Results of signals published in real time, not proof of broker-account execution."}</p>
      </section>

      {rows === null ? <p className="mt-8 rounded-xl border border-dashed border-[var(--ha-line-strong)] p-6 text-center text-[13px] text-[var(--ha-muted)]">{t.track.unavailable}</p> : <>
        <Stats rows={rows} usd={usd} t={t}/>
        <div className="mt-5"><EquityCurve rows={rows} t={t} locale={locale}/></div>
        {CRYPTO_ENGINES.map(id => {
          const mine = rows.filter(r => r.engine === id);
          const engine = engineCopy(locale, id);
          return <section key={id} className="mt-10">
            <h2 className="text-[18px] font-bold">{engine?.name} <span className="text-[13px] font-normal text-[var(--ha-faint)]">· {engine?.tf} · {t.track.closedCount(mine.length)}{isRetiredEngine(id) ? ` · ${t.track.retired}` : ""}</span></h2>
            <p className="mt-1 text-[13px] text-[var(--ha-muted)]">{engine?.style}</p>
            {mine.length ? <><Stats rows={mine} usd={usd} t={t}/><SignalTable rows={mine} usd={usd} t={t} locale={locale}/></>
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
            return mine.length ? <section key={id} className="mt-8">
              <h3 className="text-[16px] font-bold">{engine?.name} <span className="text-[13px] font-normal text-[var(--ha-faint)]">· {engine?.tf} · {t.track.closedCount(mine.length)}{isRetiredEngine(id) ? ` · ${t.track.retired}` : ""}</span></h3>
              <p className="mt-1 text-[13px] text-[var(--ha-muted)]">{engine?.style}</p>
              <Stats rows={mine} usd={usdGold} t={t}/><SignalTable rows={mine} usd={usdGold} t={t} locale={locale}/>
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
