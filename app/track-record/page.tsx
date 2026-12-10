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
import { engineCopy, formatWhenLong } from "@/lib/i18n/trade-copy";
import { formatR } from "@/lib/trading/v2/closed-trade";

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

type TimelineEntry = { signal: ClosedSignal; source: "backtest" | "live" };
const PAGE_SIZE = 50;

function Timeline({ history, live, month, page, locale }: {
  history: ClosedSignal[] | null; live: ClosedSignal[] | null;
  month: string | undefined; page: string | undefined; locale: Locale;
}) {
  const ind = locale === "id";
  const entries: TimelineEntry[] = [
    ...(history ?? []).map(signal => ({ signal, source: "backtest" as const })),
    ...(live ?? []).map(signal => ({ signal, source: "live" as const })),
  ].sort((a, b) => Date.parse(b.signal.closed_at ?? b.signal.signal_at) - Date.parse(a.signal.closed_at ?? a.signal.signal_at)
    || a.source.localeCompare(b.source) || a.signal.id.localeCompare(b.signal.id));
  const monthOf = (row: TimelineEntry) => (row.signal.closed_at ?? row.signal.signal_at).slice(0, 7);
  const months = [...new Set(entries.map(monthOf))];
  const selectedMonth = month && months.includes(month) ? month : undefined;
  const filtered = selectedMonth ? entries.filter(r => monthOf(r) === selectedMonth) : entries;
  const maxPage = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const requested = Number(page);
  const currentPage = Number.isFinite(requested) ? Math.min(maxPage, Math.max(1, Math.floor(requested))) : 1;
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const href = (m?: string, n = 1) => `/track-record?${new URLSearchParams({ ...(m ? { month: m } : {}), page: String(n) }).toString()}#timeline`;
  const price = (v: number | null) => v == null ? "—" : Number(v).toLocaleString("en-US", { maximumFractionDigits: 8 });
  return <section id="timeline" className="mt-8 scroll-mt-6">
    <h2 className="text-[22px] font-bold">{ind ? "Timeline historis & live" : "Historical & live timeline"}</h2>
    <p className="mt-2 text-[13px] leading-6 text-[var(--ha-muted)]">{ind
      ? "Satu histori berdasarkan waktu close sejak Juni 2026. Backtest adalah hasil simulasi retrospektif; live adalah sinyal yang dipublikasikan saat market berjalan, bukan bukti eksekusi broker."
      : "One history ordered by closing time since June 2026. Backtest rows are retrospective simulations; live rows are signals published in real time, not proof of broker execution."}</p>
    <div className="mt-4 grid grid-cols-3 gap-2">
      {[[ind ? "Total tercatat" : "Total records", entries.length], ["Backtest", history?.length ?? "—"], ["Live", live?.length ?? "—"]].map(([label, n]) =>
        <div key={label} className="ha-panel p-3"><div className="text-[11px] text-[var(--ha-muted)]">{label}</div><b className="text-[20px] tabular-nums">{typeof n === "number" ? n.toLocaleString(ind ? "id-ID" : "en-US") : n}</b></div>)}
    </div>
    {(history === null || live === null) && <p role="alert" className="mt-3 text-[13px] text-[#f5b544]">{ind ? "Sebagian sumber data tidak tersedia; histori dan jumlah di atas mungkin belum lengkap." : "One or more data sources are unavailable; the timeline and counts may be incomplete."}</p>}
    <nav aria-label={ind ? "Filter bulan" : "Month filter"} className="mt-4 flex flex-wrap gap-2">
      {[undefined, ...months].map(m => <Link key={m ?? "all"} href={href(m)} aria-current={m === selectedMonth ? "page" : undefined}
        className={`rounded-lg border px-3 py-2 text-[12px] ${m === selectedMonth ? "border-[var(--ha-cyan)] text-[var(--ha-cyan)]" : "border-[var(--ha-line)] text-[var(--ha-muted)]"}`}>
        {m ? new Date(`${m}-01T00:00:00Z`).toLocaleDateString(ind ? "id-ID" : "en-US", { month: "short", year: "numeric", timeZone: "UTC" }) : ind ? "Semua" : "All"}</Link>)}
    </nav>
    <div className="ha-panel mt-4 overflow-x-auto">
      <table className="w-full min-w-[760px] text-left text-[12px]">
        <thead className="border-b border-[var(--ha-line)] text-[var(--ha-muted)]"><tr>
          {(ind ? ["Waktu close", "Market / engine", "Sumber", "Side", "Entry", "Exit", "Hasil"] : ["Closed at", "Market / engine", "Source", "Side", "Entry", "Exit", "Result"]).map(h => <th key={h} className="px-3 py-3">{h}</th>)}
        </tr></thead>
        <tbody>{visible.map(({signal: r, source}) => <tr key={`${source}:${r.id}`} className="border-b border-[var(--ha-line)] last:border-b-0">
          <td className="whitespace-nowrap px-3 py-3">{formatWhenLong(r.closed_at, locale)}</td>
          <td className="px-3 py-3"><b>{r.symbol}</b><div className="text-[11px] text-[var(--ha-muted)]">{engineCopy(locale, r.engine ?? "alpha-v1")?.name ?? r.engine}</div></td>
          <td className="px-3 py-3"><span className={`text-[10px] font-bold uppercase ${source === "backtest" ? "text-[#f5b544]" : "text-[var(--ha-bull)]"}`}>{source === "backtest" ? "Backtest" : "Live"}</span></td>
          <td className="px-3 py-3">{r.side}</td>
          <td className="px-3 py-3 tabular-nums">{price(r.entry)}</td>
          <td className="px-3 py-3 tabular-nums">{price(r.exit_price)}</td>
          <td className={`px-3 py-3 font-semibold tabular-nums ${Number(r.result_r) > 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-ink)]"}`}>{formatR(r.result_r === null ? null : Number(r.result_r))}</td>
        </tr>)}
        {!visible.length && <tr><td colSpan={7} className="px-3 py-8 text-center text-[var(--ha-muted)]">{ind ? "Belum ada histori." : "No history yet."}</td></tr>}</tbody>
      </table>
    </div>
    <nav aria-label={ind ? "Halaman histori" : "History pages"} className="mt-3 flex items-center justify-between gap-3 text-[12px]">
      {currentPage > 1 ? <Link href={href(selectedMonth, currentPage - 1)} className="rounded border border-[var(--ha-line)] px-3 py-2">← {ind ? "Sebelumnya" : "Previous"}</Link> : <span/>}
      <span className="text-[var(--ha-muted)]">{currentPage} / {maxPage} · {filtered.length.toLocaleString(ind ? "id-ID" : "en-US")}</span>
      {currentPage < maxPage ? <Link href={href(selectedMonth, currentPage + 1)} className="rounded border border-[var(--ha-line)] px-3 py-2">{ind ? "Berikutnya" : "Next"} →</Link> : <span/>}
    </nav>
  </section>;
}

export default async function TrackRecordPage({ searchParams }: { searchParams: Promise<{ month?: string | string[]; page?: string | string[] }> }) {
  const locale = await getLocale();
  const t = dictionary[locale];
  const params = await searchParams;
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

      <Timeline history={simulated === null ? null : historical} live={all} month={typeof params.month === "string" ? params.month : undefined} page={typeof params.page === "string" ? params.page : undefined} locale={locale}/>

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
