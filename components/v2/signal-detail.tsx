"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Calculator, CandlestickChart, CircleDot, Clock3, Loader2, Share2, Target } from "lucide-react";
import { formatR } from "@/lib/trading/v2/closed-trade";
import { isGoldEngine, stopDistancePct, type FeedSignal } from "@/lib/trading/v2/signal-feed";
import { liveStop, markR, tp1Level } from "@/lib/trading/v2/signal-row";
import { formatUsd } from "@/lib/trading/v2/stake";
import { useI18n } from "@/components/i18n/provider";
import { localeTag } from "@/lib/i18n/locale";
import { cancelText, formatWhen, pendingText, sizeText, stopPhaseText } from "@/lib/i18n/trade-copy";
import { TierBadge } from "./tier-badge";
import CoinIcon from "./coin-icon";
import SignalChart from "./signal-chart";
import { ProgressMeter, useLivePrices } from "./signal-progress";
import { formatPrice, useSignalFeed } from "./use-signal-feed";
import { useStrategyAccount } from "./use-strategy-account";

const termTf = (tf: string) => (["15m", "4h", "1d"].includes(tf) ? tf : "1h");

function StatusPill({ s }: { s: FeedSignal }) {
  const { t, locale } = useI18n();
  const win = (s.resultR ?? 0) > 0;
  const [label, cls] = s.status === "PENDING" ? [t.signal.waitingEntry, "border-[rgba(245,185,66,.45)] text-[var(--ha-warn)]"]
    : s.status === "OPEN" ? [t.signal.activeStatus, "border-[rgba(34,200,245,.5)] text-[var(--ha-cyan)]"]
    : s.status === "EXPIRED" ? [cancelText(locale, s.cancelReason), "border-[var(--ha-line-strong)] text-[var(--ha-faint)]"]
    : win ? [t.signal.profit, "border-[rgba(31,196,127,.5)] text-[var(--ha-bull)]"] : [t.signal.finished, "border-[var(--ha-line-strong)] text-[var(--ha-muted)]"];
  return <span className={"inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-semibold " + cls}>
    {(s.status === "OPEN" || s.status === "PENDING") && <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-60"/><span className="relative inline-flex h-2 w-2 rounded-full bg-current"/></span>}
    {label}
  </span>;
}

function Level({ k, v, cls = "", hint }: { k: string; v: string; cls?: string; hint?: string }) {
  return <div className="rounded-xl border border-[var(--ha-line)] bg-[var(--ha-bg)] px-3.5 py-2.5">
    <div className="text-[10px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">{k}</div>
    <div className={"mt-0.5 text-[17px] font-bold tabular-nums " + cls}>{v}</div>
    {hint && <div className="text-[11px] text-[var(--ha-faint)]">{hint}</div>}
  </div>;
}

/** Share the result card (PNG): native share sheet on phones, otherwise open/download it. */
function ShareCard({ id, name }: { id: string; name: string }) {
  const { t } = useI18n();
  const url = `/card/signal/${id}?v=5`;
  const [busy, setBusy] = useState(false);
  async function share() {
    setBusy(true);
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) throw new Error("Result card unavailable");
      const blob = await response.blob();
      const file = new File([blob], `hidden-alpha-${name.replace(/\s+/g, "-").toLowerCase()}.png`, { type: "image/png" });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.canShare?.({ files: [file] })) await nav.share({ files: [file], title: `Hidden Alpha · ${name}` });
      else window.open(url, "_blank", "noopener");
    } catch { window.open(url, "_blank", "noopener"); }
    setBusy(false);
  }
  return <div className="space-y-2">
    <a href={url} target="_blank" rel="noopener" className="block overflow-hidden rounded-xl border border-[var(--ha-line)]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt={t.signal.shareAlt(name)} className="aspect-square w-full bg-[var(--ha-bg)] object-cover" loading="lazy"/>
    </a>
    <button type="button" onClick={share} disabled={busy} className="ha-btn-primary w-full justify-center">{busy ? <Loader2 size={15} className="animate-spin"/> : <Share2 size={15}/>}{t.signal.share}</button>
  </div>;
}

/** Only use timestamps actually persisted by the engine; never infer a fill time. Events are listed in time order. */
function LifecycleTimeline({ s }: { s: FeedSignal }) {
  const { t, locale } = useI18n();
  const when = (iso: string | null) => formatWhen(iso, locale) + (iso ? " WIB" : "");
  type Ev = { label: string; at: string | null; detail: string; tone?: string };
  const timed: Ev[] = [];
  const fills = s.events.filter(e => e.type === "grid_fill");
  const grid = s.events.some(e => e.type === "grid_level");
  if (s.filledAt && !fills.some(f => f.stage === 1)) timed.push({ label: grid ? t.signal.stageFilled(1) : t.signal.filledEvent, at: s.filledAt, detail: formatPrice(s.entry) });
  for (const f of fills) timed.push({
    label: f.stage === 1 ? t.signal.stageFilled(1) : t.signal.stageFilled(f.stage), at: f.at,
    detail: t.signal.stageDetail(formatPrice(f.price), f.units, formatPrice(f.avg), formatPrice(f.tp)), tone: f.stage > 1 ? "text-[var(--ha-warn)]" : undefined,
  });
  if (s.stopUpdatedAt && (s.stopPhase !== "initial" || liveStop(s) !== s.stop)) {
    timed.push({ label: t.signal.stopUpdate, at: s.stopUpdatedAt, detail: `${stopPhaseText(locale, s.stopPhase)} · ${formatPrice(liveStop(s))}` });
  }
  if (s.partialPrice !== null) {
    const pct = s.partialFraction === null ? "50" : (s.partialFraction * 100).toLocaleString(localeTag(locale));
    timed.push({ label: t.signal.tp1Event, at: s.partialAt, detail: t.signal.tp1Detail(pct, formatPrice(s.partialPrice)) + (s.partialAt ? "" : ` · ${t.signal.partialTime}`), tone: "text-[var(--ha-bull)]" });
  }
  // Undated entries (older TP1 rows) keep their place after the dated ones.
  timed.sort((a, b) => (a.at ? Date.parse(a.at) : Infinity) - (b.at ? Date.parse(b.at) : Infinity));
  const events: Ev[] = [{ label: t.signal.publishedEvent, at: s.signalAt, detail: `Entry ${formatPrice(s.entry)} · ${t.trade.stopInitial} ${formatPrice(s.stop)}` }, ...timed];
  if (s.status === "EXPIRED") events.push({ label: t.signal.cancelledEvent, at: s.closedAt, detail: cancelText(locale, s.cancelReason), tone: "text-[var(--ha-warn)]" });
  else if (["WIN", "LOSS", "TIMEOUT"].includes(s.status)) events.push({ label: t.signal.closedEvent, at: s.closedAt, detail: `${s.exitPrice === null ? t.signal.exitUnknown : t.signal.exitAt(formatPrice(s.exitPrice))} · ${formatR(s.resultR)}` });
  else if (s.status === "PENDING") events.push({ label: t.signal.waitingEntry, at: null, detail: s.validUntil ? t.signal.validUntil(when(s.validUntil)) : t.signal.notFilledYet });
  else if (s.status === "OPEN") {
    // What can still happen next: grid stages not yet filled, and TP1 before it is hit.
    const maxFilled = Math.max(1, ...fills.map(f => f.stage));
    for (const l of s.events) if (l.type === "grid_level" && l.stage > maxFilled)
      events.push({ label: t.signal.stageWaiting(l.stage), at: null, detail: t.signal.stageWaitingDetail(formatPrice(l.price), l.units) });
    const tp1 = tp1Level(s);
    if (tp1 !== null && s.partialPrice === null) events.push({ label: t.signal.tp1Label, at: null, detail: t.signal.tp1Waiting(formatPrice(tp1)) });
    events.push({ label: t.signal.positionOpen, at: null, detail: t.signal.watchedAuto });
  }
  return <section className="ha-panel p-4 md:p-5">
    <h2 className="flex items-center gap-2 text-[14px] font-semibold"><Clock3 size={15} className="text-[var(--ha-cyan)]"/>{t.signal.lifecycle}</h2>
    <p className="mt-1 text-[11px] text-[var(--ha-faint)]">{t.signal.lifecycleHint}</p>
    <ol className="mt-4 space-y-3 border-l border-[var(--ha-line)] pl-4">
      {events.map((event, i) => <li key={i} className="relative">
        <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-[var(--ha-surface)] bg-[var(--ha-cyan)]"/>
        <div className="flex flex-wrap items-baseline justify-between gap-1"><span className={"text-[13px] font-semibold " + (event.tone ?? "")}>{event.label}</span><span className="text-[11px] tabular-nums text-[var(--ha-faint)]">{event.at ? when(event.at) : "—"}</span></div>
        <p className="mt-0.5 text-[12px] text-[var(--ha-muted)]">{event.detail}</p>
      </li>)}
    </ol>
  </section>;
}

export default function SignalDetail({ id }: { id: string }) {
  const { t, locale } = useI18n();
  const when = (iso: string | null) => formatWhen(iso, locale) + (iso ? " WIB" : "");
  const feed = useSignalFeed(30_000);
  const { jc, jg, history, modelReady, modelError } = useStrategyAccount(feed.history, feed.updatedAt);
  const [own, setOwn] = useState<FeedSignal | null>(null);
  const [missing, setMissing] = useState(false);
  const fromFeed = feed.history.find(x => x.id === id) ?? null;
  // Older signals are not in the feed window: fetch this one directly.
  useEffect(() => {
    if (fromFeed || feed.loading) return;
    let alive = true;
    fetch(`/api/v2/signals?id=${encodeURIComponent(id)}`, { cache: "no-store" }).then(r => r.json())
      .then(j => { if (!alive) return; const it = j?.items?.[0] as FeedSignal | undefined; if (it) setOwn(it); else setMissing(true); })
      .catch(() => { if (alive) setMissing(true); });
    return () => { alive = false; };
  }, [id, fromFeed, feed.loading]);
  const s = (modelReady ? history.find(x => x.id === id) : null) ?? fromFeed ?? own;
  const prices = useLivePrices(s && (s.status === "OPEN" || s.status === "PENDING") ? [s.symbol] : []);

  const teaser = feed.teasers.find(x => x.id === id);
  if (!s && teaser) return <main className="grid min-h-[60vh] place-items-center px-4 text-center">
    <div className="ha-panel max-w-sm p-6">
      <p className="text-[15px] font-semibold">{teaser.tier === "vvip" ? t.tiers.lockedVvip : t.tiers.lockedVip}</p>
      <Link href={`/billing?tier=${teaser.tier}`} className="ha-btn-primary mt-4 inline-flex">{teaser.tier === "vvip" ? t.tiers.upgradeVvip : t.tiers.choosePlan}</Link>
      <div><Link href="/signals" className="mt-3 inline-block text-[13px] text-[var(--ha-cyan)]">← {t.signal.back}</Link></div>
    </div>
  </main>;
  if (!s) return <main className="grid min-h-[60vh] place-items-center px-4 text-center">
    {missing ? <div><p className="text-[15px] font-semibold">{t.signal.notFound}</p><Link href="/signals" className="mt-2 inline-block text-[13px] text-[var(--ha-cyan)]">← {t.signal.back}</Link></div>
      : <Loader2 className="animate-spin text-[var(--ha-faint)]"/>}
  </main>;

  // One product per market: no strategy names, only the market and the plan the signal belongs to.
  const market = isGoldEngine(s.engine) ? "Gold XAU" : "Crypto";
  const long = s.side === "LONG";
  const rr = s.takeProfit !== null ? Math.abs(s.takeProfit - s.entry) / Math.abs(s.entry - s.stop) : null;
  const closed = s.status === "WIN" || s.status === "LOSS" || s.status === "TIMEOUT";
  const j = isGoldEngine(s.engine) ? jg : jc;
  // Never display a live-only fallback while the full model is loading or unavailable.
  const usd = modelReady ? j.byId.get(s.id) ?? null : null;
  const price = prices.get(s.symbol) ?? null;

  return <main className="min-w-0">
    <header className="sticky top-14 z-30 flex items-center gap-3 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] px-4 py-3 backdrop-blur-xl lg:top-0 lg:px-6">
      <Link href="/signals" className="rounded-lg border border-[var(--ha-line)] p-2 text-[var(--ha-muted)] hover:text-[var(--ha-ink)]" aria-label={t.signal.back}><ArrowLeft size={15}/></Link>
      <div className="min-w-0">
        <h1 className="truncate text-[16px] font-semibold tracking-tight">{t.signal.detailTitle}</h1>
        <p className="text-[11px] text-[var(--ha-faint)]">{market} · {t.signal.published(when(s.signalAt))}</p>
      </div>
    </header>

    <div className="mx-auto max-w-[1400px] space-y-4 px-3 py-4 md:px-4 md:py-5 lg:px-6">
      <section className="ha-panel p-4 md:p-5">
        <div className="flex flex-wrap items-center gap-3">
          <CoinIcon symbol={s.symbol} size={40}/>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <b className="text-[22px] tracking-tight">{s.symbol.replace(/USDT$/, "")}<span className="text-[15px] font-medium text-[var(--ha-faint)]">/USDT</span></b>
              <span className={"rounded-md px-2 py-0.5 text-[12px] font-bold tracking-wider " + (long ? "bg-[var(--ha-bull-soft)] text-[var(--ha-bull)]" : "bg-[var(--ha-bear-soft)] text-[var(--ha-bear)]")}>{s.side}</span>
              <StatusPill s={s}/>
            </div>
            <div className="mt-0.5 flex items-center gap-2 text-[12px] text-[var(--ha-faint)]">{market}<TierBadge tier={s.tier ?? "vip"}/></div>
          </div>
          {price !== null && <div className="ml-auto text-right">
            <div className="text-[10px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">{t.signal.livePrice}</div>
            <div className="text-[22px] font-bold tabular-nums">{formatPrice(price)}</div>
          </div>}
          {s.status === "OPEN" && price !== null && markR(s, price) !== null && <div className="ml-auto text-right">
            <div className="text-[10px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">{t.signal.floating}</div>
            <div className={"text-[22px] font-bold tabular-nums " + ((markR(s, price) ?? 0) >= 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{formatR(markR(s, price))}</div>
          </div>}
          {closed && !modelReady && <div className="ml-auto text-[11px] text-[var(--ha-faint)]">{modelError ? (locale === "id" ? "P&L belum tersedia" : "P&L unavailable") : t.signal.loadingShort}</div>}
          {closed && usd !== null && <div className="ml-auto text-right">
            <div className="text-[10px] text-[var(--ha-faint)]">Model P&L</div>
            <div className={"text-[26px] font-bold tabular-nums " + (usd > 0 ? "text-[var(--ha-bull)] [text-shadow:0_0_20px_rgba(31,196,127,.45)]" : "text-[var(--ha-bear)] opacity-80")}>{formatUsd(usd)}</div>
          </div>}
        </div>

        {(s.status === "OPEN" || s.status === "PENDING") && price !== null && <div className="mt-4"><ProgressMeter s={{ ...s, stop: liveStop(s) }} price={price} large/></div>}

        <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-5">
          <Level k={t.signal.entry} v={formatPrice(s.entry)} cls="text-[var(--ha-cyan)]" hint={s.status === "PENDING" ? pendingText(locale, { side: s.side, entry: s.entry, stop: s.stop, validUntil: s.validUntil }) : s.filledAt ? t.signal.filledAt(when(s.filledAt)) : undefined}/>
          <Level k={stopPhaseText(locale, s.stopPhase)} v={formatPrice(liveStop(s))} cls="text-[var(--ha-bear)]" hint={`${s.stopUpdatedAt ? `${t.signal.updatedAt(when(s.stopUpdatedAt))} · ` : ""}${t.signal.initialWord} ${formatPrice(s.stop)} (${stopDistancePct(s).toLocaleString(localeTag(locale), { maximumFractionDigits: 2 })}%)`}/>
          {s.takeProfit !== null ? <Level k={t.signal.target} v={formatPrice(s.takeProfit)} cls="text-[var(--ha-bull)]" hint={rr ? t.signal.reward(rr.toLocaleString(localeTag(locale), { maximumFractionDigits: 1 })) : undefined}/>
            : <Level k={t.signal.trailExit} v={s.exitLevel !== null ? formatPrice(s.exitLevel) : t.signal.trailing} cls="text-[var(--ha-warn)]" hint={t.signal.trailHint}/>}
          <Level k={t.risk.sizeTitle} v={sizeText(locale, s, 1)} hint={t.signal.sizeHint}/>
          {closed ? <Level k={t.signal.markerExit} v={s.exitPrice !== null ? formatPrice(s.exitPrice) : "—"} hint={when(s.closedAt)}/>
            : s.status === "EXPIRED" ? <Level k={t.signal.cancelled} v={t.signal.notFilled} hint={when(s.closedAt)}/> : <Level k={t.signal.watched} v={t.signal.dayWatch} hint={t.signal.untilClose}/>}
        </div>
      </section>

      <LifecycleTimeline s={s}/>

      <section className="ha-panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[var(--ha-line)] px-4 py-2.5 text-[12px] text-[var(--ha-muted)]">
          <span className="font-semibold text-[var(--ha-ink)]">{s.symbol} · {s.timeframe}</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-[#22c8f5]"/>{t.signal.entry}</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 border-t-2 border-dashed border-[#f0445a]"/>{t.signal.stopLoss}</span>
          {s.takeProfit !== null ? <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 border-t-2 border-dashed border-[#1fc47f]"/>{t.signal.target}</span>
            : <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 border-t-2 border-dotted border-[#f5b942]"/>{t.signal.trailExit}</span>}
          <span className="ml-auto text-[var(--ha-faint)]">{t.signal.chartTime}</span>
        </div>
        <SignalChart s={s}/>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        {s.reasons.length > 0 && <section className="ha-panel p-4">
          <h2 className="flex items-center gap-2 text-[14px] font-semibold"><Target size={15} className="text-[var(--ha-cyan)]"/>{t.signal.why}</h2>
          <ul className="mt-2 space-y-1.5 text-[13px] leading-6 text-[var(--ha-muted)]">{s.reasons.map((r, i) => <li key={i} className="flex gap-2"><CircleDot size={12} className="mt-1.5 shrink-0 text-[var(--ha-faint)]"/>{r}</li>)}</ul>
        </section>}
        <section className="ha-panel flex flex-col gap-2 p-4">
          {closed && usd !== null && <ShareCard id={s.id} name={`${s.symbol.replace(/USDT$/, "")} ${s.side}`}/>}
          <Link href={`/terminal?symbol=${s.symbol}&tf=${termTf(s.timeframe)}`} className="ha-btn-primary justify-center"><CandlestickChart size={15}/>{t.signal.openTerminal}</Link>
          <Link href={`/risk?entry=${s.entry}&side=${s.side}&stop=${s.stop}`} className="ha-btn-ghost justify-center"><Calculator size={15}/>{t.signal.sizeCalc}</Link>
        </section>
      </div>
    </div>
  </main>;
}
