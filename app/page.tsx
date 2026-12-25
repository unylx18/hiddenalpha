import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookOpen, Check, LineChart, Radar, Send } from "lucide-react";
import { getUniverse } from "@/lib/market-data/bybit-universe";
import { compactUsd, marketPulse, type MarketPulse, type RadarRow } from "@/lib/trading/v2/market-pulse";
import { PLANS, trialLength, formatIdr } from "@/lib/billing/plans";
import { FEATURE_ROWS } from "@/lib/billing/tiers";
import { MIN_SIGNALS_FOR_STATS, getEngineOpenCounts, openOnEngines, summarize } from "@/lib/track-record";
import { ACTIVE_CRYPTO_ENGINES, ACTIVE_GOLD_ENGINES } from "@/lib/trading/v2/signal-feed";
import { JOURNEY, journey } from "@/lib/trading/v2/stake";
import { getPublicStrategyRecord } from "@/lib/trading/v2/strategy-history";
import { SiteFooter, SiteHeader } from "@/components/site-footer";
import { telegramAlertsEnabled } from "@/lib/telegram/enabled";
import { formatJourneyCapital, formatJourneyCompact, formatJourneyRisk } from "@/lib/i18n/capital";
import { dictionary, type Dictionary } from "@/lib/i18n/dictionary";
import { localeTag } from "@/lib/i18n/locale";
import { getLocale } from "@/lib/i18n/server";
import { welcomeCopy } from "@/lib/i18n/welcome-copy";
import { HeatTiles, PlanDemo, ReplayDemo, StreakDemo } from "@/components/welcome/demos";
import { Doors } from "@/components/welcome/doors";
import { WelcomeMotion } from "@/components/welcome/motion";
import { vars } from "@/components/welcome/vars";
import "@/components/welcome/welcome.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = dictionary[await getLocale()].home;
  return {
    title: { absolute: t.metaTitle },
    description: telegramAlertsEnabled() ? t.metaDescription : t.metaDescriptionNoTelegram,
  };
}
export const revalidate = 60;


async function liveMarket(): Promise<{ pulse: MarketPulse; top: RadarRow[]; strip: RadarRow[]; at: number } | null> {
  try { const u = await getUniverse(); return { pulse: marketPulse(u.rows), top: u.rows.slice(0, 12), strip: u.rows.slice(12, 30), at: u.fetchedAt }; }
  catch { return null; }
}

function heat(change: number) {
  const m = Math.min(1, Math.abs(change) / 8);
  if (Math.abs(change) < 0.05) return "hsl(205 30% 14%)";
  return change > 0 ? `hsl(152 ${45 + 25 * m}% ${13 + 17 * m}%)` : `hsl(355 ${45 + 30 * m}% ${14 + 18 * m}%)`;
}

function MarketPreview({ live, t, locale }: { live: Awaited<ReturnType<typeof liveMarket>>; t: Dictionary; locale: Awaited<ReturnType<typeof getLocale>> }) {
  if (!live) return null;
  const { pulse, top, at } = live;
  const up = pulse.pairs ? (pulse.advancing / pulse.pairs) * 100 : 0, down = pulse.pairs ? (pulse.declining / pulse.pairs) * 100 : 0;
  const clock = new Date(at).toLocaleTimeString(localeTag(locale), { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" });
  return <div className="relative">
    <div aria-hidden className="absolute -inset-6 rounded-[28px] bg-[radial-gradient(closest-side,rgba(34,200,245,.18),transparent)] blur-2xl"/>
    <div className="relative overflow-hidden rounded-2xl border border-[var(--ha-line-strong)] bg-[var(--ha-surface)] shadow-[0_40px_120px_-40px_rgba(0,0,0,.9)]">
      <div className="flex items-center gap-2 border-b border-[var(--ha-line)] px-4 py-2.5">
        <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]/70"/><span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]/70"/><span className="h-2.5 w-2.5 rounded-full bg-[#28c840]/70"/>
        <span className="ml-2 text-[11px] text-[var(--ha-faint)]">{t.home.radarTitle}</span>
        <span className="ml-auto flex items-center gap-1.5 text-[11px] text-[var(--ha-faint)]"><span className="ha-live-dot"/>{t.home.liveAt(clock)}</span>
      </div>
      <div className="p-4">
        <div className="flex items-baseline justify-between gap-3">
          <div className="text-[15px] font-semibold">{t.home.mood[pulse.mood]}</div>
          <div className="text-[12px] tabular-nums text-[var(--ha-muted)]">{t.home.marketsTurnover(pulse.pairs, compactUsd(pulse.turnover24h))}</div>
        </div>
        <div className="mt-2.5 flex h-1.5 overflow-hidden rounded-full bg-[var(--ha-raised)]">
          <div style={{ width: `${up}%` }} className="bg-[var(--ha-bull)]"/><div style={{ width: `${100 - up - down}%` }}/><div style={{ width: `${down}%` }} className="bg-[var(--ha-bear)]"/>
        </div>
        <div className="mt-1.5 flex justify-between text-[11px] tabular-nums"><span className="text-[var(--ha-bull)]">{t.home.up(pulse.advancing)}</span><span className="text-[var(--ha-bear)]">{t.home.down(pulse.declining)}</span></div>
        <HeatTiles coins={top.map(r => ({ symbol: r.symbol, base: r.base, price: r.price, change24h: r.change24h, turnover24h: r.turnover24h, funding: r.funding, high24h: r.high24h, low24h: r.low24h, rangePos: r.rangePos, color: heat(r.change24h) }))}/>
      </div>
    </div>
  </div>;
}

export default async function LandingPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const { deleted } = await searchParams;
  const locale = await getLocale();
  const t = dictionary[locale];
  const capital = formatJourneyCapital(locale);
  const risk = formatJourneyRisk(locale, JOURNEY.riskPct);
  const [book, live, opens] = await Promise.all([getPublicStrategyRecord(), liveMarket(), getEngineOpenCounts()]);
  const cryptoRows = book?.crypto ?? null;
  const trip = journey((cryptoRows ?? []).map(r => ({ id: r.id, resultR: r.result_r === null ? null : Number(r.result_r), filledAt: r.filled_at ?? r.signal_at, closedAt: r.closed_at })));
  const cryptoStats = cryptoRows ? summarize(cryptoRows) : null;
  const goldTrip = journey((book?.gold ?? []).map(r => ({ id: r.id, resultR: r.result_r === null ? null : Number(r.result_r), filledAt: r.filled_at ?? r.signal_at, closedAt: r.closed_at })));
  const enough = Boolean(cryptoStats && cryptoStats.closed >= MIN_SIGNALS_FOR_STATS);
  const winRate = cryptoStats && cryptoStats.winRate !== null ? Math.round(cryptoStats.winRate * 100) : null;
  const sinceIso = cryptoRows?.reduce<string | null>((earliest, row) => earliest === null || row.signal_at < earliest ? row.signal_at : earliest, null);
  const sinceLabel = sinceIso ? new Date(sinceIso).toLocaleDateString(localeTag(locale), { day: "numeric", month: "short", year: "numeric" }) : "";
  const running = openOnEngines(opens, ACTIVE_CRYPTO_ENGINES);
  const goldOpen = openOnEngines(opens, ACTIVE_GOLD_ENGINES);
  const money = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
  const journeyLabel = t.capital.journeyStat(formatJourneyCompact(locale));
  const telegramOn = telegramAlertsEnabled();
  const w = welcomeCopy[locale];
  // Risk and signals have their own playable sections; the grid holds the rest.
  const features = [
    { ...t.home.features[0], Icon: Radar }, { ...t.home.features[1], Icon: LineChart }, { ...t.home.features[4], Icon: BookOpen },
    ...(telegramOn ? [{ title: t.home.telegramTitle, body: t.home.telegramOn, Icon: Send }] : []),
  ];
  const demos = [{ copy: w.plan, demo: <PlanDemo/> }, { copy: w.replay, demo: <ReplayDemo/> }, { copy: w.streak, demo: <StreakDemo/> }];

  return <WelcomeMotion className="min-h-screen bg-[var(--ha-bg)] text-[var(--ha-ink)]">
    <SiteHeader/>

    {deleted && <p role="status" className="mx-auto mt-4 max-w-4xl rounded-lg border border-[var(--ha-line-strong)] px-4 py-3 text-center text-[13px] text-[var(--ha-muted)]">{t.home.deleted}</p>}

    <section className="relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-0 [background-image:radial-gradient(900px_460px_at_30%_-15%,rgba(34,200,245,.14),transparent)]"/>
      <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-16 lg:grid-cols-[1.05fr_1fr] lg:pt-24">
        <div>
          <div className="wl-mark mb-6"><Doors className="h-full w-full"/></div>
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-[var(--ha-line-strong)] px-3 py-1 text-[12px] font-medium text-[var(--ha-muted)]">
            <span className="ha-live-dot"/>{live ? t.home.pairsLive(live.pulse.pairs) : t.home.terminalFallback}
          </p>
          <h1 className="text-[40px] font-semibold leading-[1.05] tracking-[-0.03em] sm:text-[56px]">
            <span className="wl-rise block" style={vars({ "--i": 1 })}>{t.home.hero1}</span>
            <span className="wl-rise block" style={vars({ "--i": 2 })}>{t.home.hero2}</span>
            <span className="wl-rise block text-[var(--ha-cyan)]" style={vars({ "--i": 4 })}>{t.home.heroAccent}</span>
          </h1>
          <p className="mt-6 max-w-xl text-[17px] leading-8 text-[var(--ha-muted)]">{t.home.lede}</p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/signup" className="ha-btn-primary px-6 py-3 text-[15px]">{t.home.trialCta(trialLength(locale))} <ArrowRight size={16}/></Link>
            <Link href="/track-record" className="ha-btn-ghost px-5 py-3 text-[15px]">{t.home.seeTrack}</Link>
          </div>
          <p className="mt-3 text-[13px] text-[var(--ha-faint)]">{t.home.noCard}</p>
        </div>
        <MarketPreview live={live} t={t} locale={locale}/>
      </div>
    </section>

    {live && <div className="wl-strip" data-live aria-hidden="true"><div>
      {[0, 1].flatMap(copy => live.strip.map(r => <span key={copy + r.symbol}><b className="font-semibold">{r.base}</b><i className={"not-italic " + (r.change24h >= 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{r.change24h > 0 ? "+" : ""}{r.change24h.toFixed(2)}%</i></span>))}
    </div></div>}

    <section id="track-record" className="mx-auto max-w-5xl scroll-mt-20 px-5 pb-10 pt-16">
      <div className="ha-panel p-6" data-reveal>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-bold">{t.home.trackTitle}</h2>
            <p className="mt-1 text-[13px] text-[var(--ha-muted)]">{t.home.trackLede}</p>
          </div>
          <Link href="/track-record" className="text-[13px] font-semibold text-[var(--ha-cyan)] hover:underline">{t.home.seeAll}</Link>
        </div>
        {cryptoStats && enough ? <div className="mt-5">
          <p className="text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">Crypto</p>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            [t.home.closedSignals, String(cryptoStats.closed), false],
            [t.home.winRate, winRate === null ? "—" : `${winRate}%`, false],
            [journeyLabel, money(trip.equity), true],
            [t.home.running, running === null ? "—" : String(running), false],
          ].map(([k, v, journey]) => <div key={String(k)} className="rounded-xl border border-[var(--ha-line)] p-4">
            <div className="text-[11px] uppercase tracking-wider text-[var(--ha-faint)]">{k}</div>
            <div className={"mt-1 text-[24px] font-bold tabular-nums " + (journey && trip.pnl > 0 ? "text-[var(--ha-bull)] [text-shadow:0_0_20px_rgba(31,196,127,.45)]" : "")}>{v}</div>
          </div>)}
          </div>
        </div> : <div className="mt-5 rounded-xl border border-dashed border-[var(--ha-line-strong)] p-5 text-center">
          <p className="text-[14px] font-semibold">{book === null ? t.track.unavailable : t.home.engineNew(sinceLabel, cryptoStats?.closed ?? 0)}</p>
          <p className="mx-auto mt-1 max-w-xl text-[12px] leading-5 text-[var(--ha-muted)]">{t.home.statsLater(MIN_SIGNALS_FOR_STATS)}</p>
          <Link href="/track-record" className="mt-3 inline-block text-[13px] font-semibold text-[var(--ha-cyan)] hover:underline">{t.home.checkClosed}</Link>
        </div>}
        {book && book.gold.length > 0 && <p className="mt-3 text-[13px] tabular-nums text-[var(--ha-muted)]">{t.home.goldSummary(money(goldTrip.equity), book.gold.length, goldOpen ?? 0)}</p>}
        <p className="mt-4 text-[11px] leading-5 text-[var(--ha-faint)]">{t.capital.referenceNote(capital, risk)}</p>
      </div>
    </section>

    <section className="mx-auto max-w-6xl overflow-x-clip px-5">
      {demos.map(({ copy, demo }, i) => <div key={copy.title[0]} className={"wl-block " + (i % 2 ? "wl-flip" : "")}>
        <div data-reveal>
          <h2 className="wl-h2">{copy.title[0]}<br/><em>{copy.title[1]}</em></h2>
          <p className="mt-4 max-w-[46ch] text-[16px] leading-7 text-[var(--ha-muted)]">{copy.lede}</p>
        </div>
        <div data-reveal>{demo}</div>
      </div>)}
    </section>

    <section className="mx-auto max-w-6xl px-5 pb-20 pt-12">
      <h2 className="mb-2 text-center text-[30px] font-semibold tracking-[-0.02em]">{w.more.title}</h2>
      <p className="mb-10 text-center text-[15px] text-[var(--ha-muted)]">{w.more.lede}</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {features.map(({ Icon, ...f }) => {
          return <div key={f.title} className="ha-panel p-5" data-reveal>
            <Icon size={20} className="text-[var(--ha-cyan)]"/>
            <h3 className="mt-3 text-[15px] font-semibold">{f.title}</h3>
            <p className="mt-1.5 text-[13px] leading-6 text-[var(--ha-muted)]">{f.body}</p>
          </div>;
        })}
      </div>
    </section>

    <section id="harga" className="mx-auto max-w-4xl scroll-mt-20 px-5 pb-20">
      <h2 className="mb-2 text-center text-[26px] font-bold tracking-tight">{t.home.priceTitle}</h2>
      <p className="mb-10 text-center text-[14px] text-[var(--ha-muted)]">{t.home.priceLede(trialLength(locale))}</p>
      <div className="grid gap-4 md:grid-cols-2">
        {(["vip", "vvip"] as const).map(tier => {
          const m = PLANS[tier === "vip" ? "monthly" : "vvip_monthly"], y = PLANS[tier === "vip" ? "yearly" : "vvip_yearly"];
          const vvip = tier === "vvip";
          return <div key={tier} className={"ha-panel relative p-6 " + (vvip ? "border-[var(--ha-warn)]/45 shadow-[0_0_0_1px_rgba(245,185,66,.2)]" : "shadow-[0_0_0_1px_rgba(34,200,245,.3)]")}>
            {vvip && <span className="absolute right-5 top-5 rounded-full bg-[var(--ha-warn)]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--ha-warn)]">{locale === "id" ? "Paling lengkap" : "Most complete"}</span>}
            <div className={"text-[14px] font-bold tracking-[.18em] " + (vvip ? "text-[var(--ha-warn)]" : "text-[var(--ha-cyan)]")}>{tier.toUpperCase()}</div>
            <div className="mt-2 text-[34px] font-bold tabular-nums">{formatIdr(m.priceIdr)}<span className="text-[14px] font-medium text-[var(--ha-faint)]">/{t.home.perMonth}</span></div>
            <div className="mt-1 text-[12px] text-[var(--ha-faint)]">{locale === "id" ? "atau" : "or"} {formatIdr(y.priceIdr)}/{t.home.perYear} · {locale === "id" ? "hemat" : "save"} {formatIdr(m.priceIdr * 12 - y.priceIdr)}</div>
            <p className="mt-3 text-[13px] leading-6 text-[var(--ha-muted)]">{vvip ? t.tiers.vvipLede : t.tiers.vipLede}</p>
            <ul className="mt-4 space-y-2 text-[13px]">
              {FEATURE_ROWS.map(r => {
                const on = r[tier];
                return <li key={r.id} className={"flex gap-2 " + (on ? "text-[var(--ha-muted)]" : "text-[var(--ha-faint)] line-through")}>
                  <Check size={15} className={"mt-0.5 shrink-0 " + (on ? (vvip ? "text-[var(--ha-warn)]" : "text-[var(--ha-bull)]") : "opacity-30")}/>{t.tiers.featureNames[r.id as keyof typeof t.tiers.featureNames]}{on === "partial" ? ` (${t.tiers.partial})` : ""}</li>;
              })}
            </ul>
            <Link href="/signup" className={(vvip ? "ha-btn-ghost border-[var(--ha-warn)]/50" : "ha-btn-primary") + " mt-6 w-full justify-center py-3"}>{t.home.tryFirst}</Link>
          </div>;
        })}
      </div>
      <p className="mt-4 text-center text-[12px] text-[var(--ha-faint)]">{locale === "id" ? "Bayar dengan QRIS atau USDT (BEP20). Tanpa perpanjangan otomatis." : "Pay with QRIS or USDT (BEP20). No automatic renewal."}</p>
    </section>

    <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-5 pb-20">
      <h2 className="mb-8 text-center text-[26px] font-bold tracking-tight">{t.home.faqTitle}</h2>
      <div className="space-y-3">
        {t.home.faqs.map(f => {
          const q = typeof f.q === "function" ? f.q(trialLength(locale)) : f.q;
          return <details key={q} className="ha-panel group p-5">
            <summary className="cursor-pointer list-none text-[14px] font-semibold marker:hidden">{q}</summary>
            <p className="mt-3 text-[13px] leading-6 text-[var(--ha-muted)]">{f.a}</p>
          </details>;
        })}
      </div>
    </section>

    <section className="mx-auto max-w-4xl px-5 pb-20 text-center">
      <div className="ha-panel p-10" data-reveal>
        <Doors className="mx-auto mb-5 h-20 w-20"/>
        <h2 className="text-[24px] font-bold tracking-tight">{t.home.closing}</h2>
        <Link href="/signup" className="ha-btn-primary mt-6 px-6 py-3 text-[15px]">{t.home.startTrial(trialLength(locale))} <ArrowRight size={16}/></Link>
      </div>
    </section>

    <SiteFooter/>
  </WelcomeMotion>;
}
