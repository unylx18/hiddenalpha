import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, FlaskConical } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site-footer";
import { EquityCurve, SignalTable, Stats, journeyOf, type Usd } from "@/components/track-record/record-parts";
import { SIM_WINDOW, getSimSignals } from "@/lib/sim-record";
import { getClosedSignals, type ClosedSignal } from "@/lib/track-record";
import { JOURNEY } from "@/lib/trading/v2/stake";
import { ACTIVE_CRYPTO_ENGINES, ACTIVE_GOLD_ENGINES, isCryptoEngine, isGoldEngine, isRetiredEngine } from "@/lib/trading/v2/signal-feed";
import { formatJourneyCapital, formatJourneyRisk } from "@/lib/i18n/capital";
import { dictionary, type Dictionary } from "@/lib/i18n/dictionary";
import type { Locale } from "@/lib/i18n/locale";
import { getLocale } from "@/lib/i18n/server";
import { engineCopy } from "@/lib/i18n/trade-copy";

export async function generateMetadata(): Promise<Metadata> {
  const t = dictionary[await getLocale()].sim;
  return { title: t.metaTitle, description: t.metaDescription, robots: { index: false } };
}
export const dynamic = "force-dynamic";

const day = (d: string, locale: Locale) => new Date(`${d}T00:00:00Z`).toLocaleDateString(locale === "id" ? "id-ID" : "en-US", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const ROWS_PER_ENGINE = 20;

function Market({ title, rows, engines, window, curveId, t, locale }: {
  title: string; rows: ClosedSignal[]; engines: readonly string[]; window: { from: string; to: string };
  curveId: string; t: Dictionary; locale: Locale;
}) {
  const j = journeyOf(rows);
  const usd: Usd = r => j.byId.get(r.id) ?? 0;
  return <section className="mt-10">
    <h2 className="text-[22px] font-bold">{title} <span className="text-[13px] font-normal text-[var(--ha-faint)]">· {t.sim.period(day(window.from, locale), day(window.to, locale))} · {t.track.closedCount(rows.length)}</span></h2>
    {rows.length ? <><Stats rows={rows} usd={usd} t={t}/><div className="mt-5"><EquityCurve rows={rows} t={t} locale={locale} id={curveId} sim/></div></>
      : <p className="mt-3 rounded-xl border border-dashed border-[var(--ha-line-strong)] p-5 text-center text-[13px] text-[var(--ha-muted)]">{t.track.noneInCategory}</p>}
    {engines.map(id => {
      const mine = rows.filter(r => r.engine === id);
      const engine = engineCopy(locale, id);
      return mine.length ? <section key={id} className="mt-8">
        <h3 className="text-[16px] font-bold">{engine?.name ?? id} <span className="text-[13px] font-normal text-[var(--ha-faint)]">· {engine?.tf} · {t.track.closedCount(mine.length)}</span></h3>
        <p className="mt-1 text-[13px] text-[var(--ha-muted)]">{engine?.style}</p>
        <Stats rows={mine} usd={usd} t={t}/>
        <SignalTable rows={mine} usd={usd} t={t} locale={locale} sim limit={ROWS_PER_ENGINE}/>
      </section> : null;
    })}
  </section>;
}

export default async function SimulationPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const preview = (await searchParams).preview === "1";
  const locale = await getLocale();
  const t = dictionary[locale];
  const [all, liveAll] = await Promise.all([getSimSignals(), getClosedSignals()]);
  const liveGold = liveAll ? liveAll.filter(r => isGoldEngine(r.engine ?? "")) : [];
  const jl = journeyOf(liveGold);
  const usdLive: Usd = r => jl.byId.get(r.id) ?? 0;
  // Only engines that still publish: the replay shows what the current rule set would have done.
  const crypto = all ? all.filter(r => isCryptoEngine(r.engine ?? "") && !isRetiredEngine(r.engine ?? "")) : [];
  const gold = all ? all.filter(r => isGoldEngine(r.engine ?? "") && !isRetiredEngine(r.engine ?? "")) : [];
  const scalp = all && preview ? all.filter(r => r.engine === "scalp-30m") : [];
  const capital = formatJourneyCapital(locale);
  const risk = formatJourneyRisk(locale, JOURNEY.riskPct);

  return <div className="min-h-screen bg-[var(--ha-bg)] text-[var(--ha-ink)]">
    <SiteHeader/>
    <main className="mx-auto max-w-6xl px-4 py-8 md:px-5 md:py-12">
      <h1 className="flex items-center gap-2 text-[26px] font-bold tracking-tight md:text-[30px]"><FlaskConical size={26} className="text-[#f5b544]"/>{t.sim.title}</h1>
      <p className="mt-2 max-w-3xl text-[14px] leading-6 text-[var(--ha-muted)]">{t.sim.lede}</p>

      <div role="note" className="mt-6 rounded-xl border-2 border-[#f5b544] bg-[rgba(245,181,68,.08)] p-5 text-[13px] leading-6">
        <b className="text-[15px] text-[#f5b544]">{t.sim.warnTitle}</b>
        <p className="mt-1 text-[var(--ha-muted)]">{t.sim.warnBody}</p>
      </div>

      <details className="mt-4 rounded-xl border border-[var(--ha-line)] p-5 text-[13px] leading-6 text-[var(--ha-muted)]">
        <summary className="cursor-pointer font-semibold text-[var(--ha-ink)]">{t.sim.howTitle}</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">{t.sim.how.map(line => <li key={line}>{line}</li>)}</ul>
      </details>

      {all === null ? <p className="mt-8 rounded-xl border border-dashed border-[var(--ha-line-strong)] p-6 text-center text-[13px] text-[var(--ha-muted)]">{t.sim.unavailable}</p> : <>
        <Market title={t.sim.gold} rows={gold} engines={ACTIVE_GOLD_ENGINES} window={SIM_WINDOW.gold} curveId="simg" t={t} locale={locale}/>
        <section className="mt-10 rounded-xl border border-[var(--ha-bull)] bg-[rgba(31,196,127,.05)] p-5">
          <h2 className="text-[18px] font-bold text-[var(--ha-bull)]">{t.sim.liveGoldTitle(day(SIM_WINDOW.gold.to, locale))}</h2>
          <p className="mt-1 text-[13px] text-[var(--ha-muted)]">{t.sim.liveGoldBody}</p>
          {liveGold.length ? <><Stats rows={liveGold} usd={usdLive} t={t}/><SignalTable rows={liveGold} usd={usdLive} t={t} locale={locale} limit={10}/></>
            : <p className="mt-3 text-[13px] text-[var(--ha-muted)]">{t.track.noneInCategory}</p>}
          <Link href="/track-record" className="mt-3 inline-block text-[13px] font-semibold text-[var(--ha-cyan)] hover:underline">{t.sim.seeLive} →</Link>
        </section>
        <Market title={t.sim.crypto} rows={crypto} engines={ACTIVE_CRYPTO_ENGINES} window={SIM_WINDOW.crypto} curveId="simc" t={t} locale={locale}/>
        {scalp.length ? <div className="mt-10 rounded-xl border border-dashed border-[#f5b544] p-5">
          <p className="text-[13px] text-[var(--ha-muted)]">{t.sim.scalpBody}</p>
          <Market title={t.sim.scalpTitle} rows={scalp} engines={["scalp-30m"]} window={SIM_WINDOW.crypto} curveId="sims" t={t} locale={locale}/>
        </div> : null}
        <p className="mt-6 text-[11px] leading-5 text-[var(--ha-faint)]">{t.capital.journeyNote(capital, risk)}</p>
      </>}

      <div className="ha-panel mt-10 flex flex-wrap items-center justify-between gap-4 p-6">
        <p className="text-[13px] text-[var(--ha-muted)]">{t.sim.liveAfter}</p>
        <Link href="/track-record" className="ha-btn-primary">{t.sim.seeLive} <ArrowRight size={15}/></Link>
      </div>
    </main>
    <SiteFooter/>
  </div>;
}
