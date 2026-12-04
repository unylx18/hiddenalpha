"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Check, CircleDot, Clock3, Flame, Loader2, RefreshCw, Trophy, UserPlus, Users, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { formatR, isClosedStatus } from "@/lib/trading/v2/closed-trade";
import { ENGINES, LIVE_ENGINES, MAX_LEVERAGE, feedStats, leverageForRisk, minutesLeft, sizeLabel, stopDistancePct, type FeedSignal } from "@/lib/trading/v2/signal-feed";
import { cancelReasonLabel, pendingValidityText } from "@/lib/trading/v2/pending-validity";
import { liveStop, markR, stopPhaseLabel } from "@/lib/trading/v2/signal-row";
import { JOURNEY, formatUsd, journey } from "@/lib/trading/v2/stake";
import SignalBell from "./signal-bell";
import CoinIcon from "./coin-icon";
import { formatPrice, useSignalFeed } from "./use-signal-feed";
import { ProgressMeter, useLivePriceSnapshot } from "./signal-progress";

type Filter = "all" | "pending" | "active" | "closed" | "cancelled";
type Cat = "all" | (typeof LIVE_ENGINES)[number];
/** Dollar result of one signal inside the journey account. */
type Usd = (s: FeedSignal) => number;
const money = (v: number) => "$" + Math.round(v).toLocaleString("en-US");

type AccountJourney = ReturnType<typeof journey>;

const money2 = (v: number) =>
  v.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const signedMoney = (v: number) =>
  (v > 0 ? "+" : "") + money2(v);

const pnlTone = (v: number) =>
  v > 0 ? "text-[var(--ha-bull)]"
  : v < 0 ? "text-[var(--ha-bear)]"
  : "text-[var(--ha-muted)]";

// Match the existing journey's entry-time risk basis.
function entryBalance(
  signal: FeedSignal,
  account: AccountJourney
): number | null {
  const entered = Date.parse(
    signal.filledAt ?? signal.signalAt ?? ""
  );

  if (!Number.isFinite(entered)) return null;

  let balance = account.start;

  for (const point of account.curve) {
    if (Date.parse(point.at) <= entered) {
      balance = point.equity;
    }
  }

  return Math.max(0, balance);
}

// Separate locked partial profit from floating profit.
// Both remain outside the closed-only journey balance.
function openPnl(
  signal: FeedSignal,
  price: number | null | undefined,
  balance: number | null
) {
  if (
    signal.status !== "OPEN" ||
    price == null ||
    !Number.isFinite(price) ||
    balance == null ||
    !Number.isFinite(balance)
  ) return null;

  const r = markR(signal, price);

  if (r == null || !Number.isFinite(r)) return null;

  const risk = balance * JOURNEY.riskPct / 100;
  const total = r * risk;

  let partial = 0;

  if (signal.partialPrice != null) {
    const partialR = markR(
      { ...signal, partialPrice: null },
      signal.partialPrice
    );

    const fraction = signal.partialFraction == null
      ? 0.5
      : Math.min(1, Math.max(0, signal.partialFraction));

    if (partialR == null) return null;

    partial = partialR * fraction * risk;
  }

  if (![total, partial].every(Number.isFinite)) return null;

  return {
    r,
    total,
    partial,
    floating: total - partial,
  };
}

type SideF = "all" | "LONG" | "SHORT";
const FILTER_LABEL: Record<Filter, string> = { all: "All", pending: "Pending", active: "Active", closed: "Closed", cancelled: "Cancelled" };
/** Same rule as the public track record: WIN, LOSS or TIMEOUT, even if R was not stored. */
const isClosed = (s: FeedSignal) => isClosedStatus(s.status);
const base = (sym: string) => sym.replace(/USDT$/, "");
/** How long the trade was open: "5 jam", "3 hari". */
const days = (s: FeedSignal) => {
  if (!s.closedAt || !s.filledAt) return null;
  const h = (Date.parse(s.closedAt) - Date.parse(s.filledAt)) / 3_600_000;
  return h < 24 ? `${Math.max(1, Math.round(h))} jam` : `${Math.round(h / 24)} hari`;
};

/** Small category badge: "Intraday 15m". */
function EngineTag({ engine }: { engine: string }) {
  const e = ENGINES[engine];
  if (!e) return null;
  const tone = engine === "trend-d1" ? "border-[rgba(34,200,245,.35)] text-[var(--ha-cyan)]" : engine === "swing-4h" ? "border-[rgba(167,139,250,.4)] text-[#b9a6ff]" : "border-[rgba(245,185,66,.4)] text-[var(--ha-warn)]";
  return <span className={"inline-flex items-center rounded-md border px-1.5 py-0.5 text-[10px] font-semibold tracking-wide " + tone}>{e.short} {e.tf}</span>;
}
/** Signals published since 00:00 WIB today. */
const todayWib = (items: FeedSignal[], now: number) => {
  const start = Math.floor((now + 7 * 3_600_000) / 86_400_000) * 86_400_000 - 7 * 3_600_000;
  return items.filter(s => Date.parse(s.signalAt) >= start).length;
};

const fmtTime = (iso: string | null) => iso
  ? new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false })
  : "—";


/**
 * Journey: one simulated account that follows every signal automatically, risking 1% of its
 * equity per trade so results compound. Nobody has to enter a capital amount.
 */
function Hero({
  items, all, usd, now, cat, prices, ready, stale, hasFeed,
}: {
  items: FeedSignal[];
  all: FeedSignal[];
  usd: Usd;
  now: number;
  cat: Cat;
  prices: Map<string, number>;
  ready: boolean;
  stale: boolean;
  hasFeed: boolean;
}) {
  const j = journey(all);
  const closed = items.filter(isClosed);
  const st = feedStats(items);
  const part = closed.reduce((sum, s) => sum + usd(s), 0);
  const best = closed.reduce<FeedSignal | null>((b, s) => usd(s) > (b ? usd(b) : 0) ? s : b, null);
  const active = all.filter(s => s.status === "OPEN");

  const values = active.map(signal =>
    openPnl(
      signal,
      prices.get(signal.symbol),
      entryBalance(signal, j)
    )
  );

  const complete =
    ready &&
    all.length < 200 &&
    values.every(v => v !== null);

  const floating = complete
    ? values.reduce((sum, v) => sum + (v?.total ?? 0), 0)
    : 0;

  const equity = j.equity + floating;
  const pnl = equity - j.start;

  const pct = pnl / j.start * 100;

  const up = pnl > 0;

  const note = !hasFeed
    ? "Loading"
    : all.length >= 200
      ? "Feed limit reached"
      : !complete
        ? "Live prices unavailable"
        : stale && active.length > 0
          ? "Prices delayed"
          : "";
  return <section className="relative overflow-hidden rounded-2xl border border-[var(--ha-line-strong)] bg-[radial-gradient(120%_140%_at_0%_0%,rgba(34,200,245,.14),transparent_55%),radial-gradient(90%_120%_at_100%_100%,rgba(31,196,127,.12),transparent_60%),var(--ha-surface)] p-4 md:p-5">
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <div className="text-[10px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]" title={`Simulasi modal awal ${money(JOURNEY.start)}, risiko ${JOURNEY.riskPct}% per sinyal, sebelum biaya exchange`}>Execution Account</div>
        <div className="mt-0.5 flex flex-wrap items-baseline gap-x-3">
          <span className={"text-[30px] font-bold leading-none tracking-tight tabular-nums md:text-[36px] " + (up ? "text-[var(--ha-bull)] [text-shadow:0_0_24px_rgba(31,196,127,.45)]" : pnl < 0 ? "text-[var(--ha-bear)]" : "text-[var(--ha-ink)]")}>{hasFeed ? money(equity) : "—"}</span>
          <span className={"text-[13px] tabular-nums " + (up ? "font-semibold text-[var(--ha-bull)]" : pnlTone(pnl))}>{hasFeed ? `${signedMoney(pnl)} (${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%)` : "Loading"}</span>
        </div>
        {cat !== "all" && closed.length > 0 && <div className="mt-1 text-[12px] text-[var(--ha-muted)]">Kontribusi {ENGINES[cat].name}: <b className={part > 0 ? "text-[var(--ha-bull)]" : ""}>{formatUsd(part)}</b></div>}
      </div>
      <div className="grid w-full grid-cols-4 gap-2 sm:w-auto sm:gap-5">
        {[
          { k: "Win rate", v: st.winRate === null ? "—" : `${st.winRate}%`, icon: Trophy },
          { k: "Best trade", v: best ? formatUsd(usd(best)) : "—", icon: Flame, good: Boolean(best) },
          { k: "Active", v: String(items.filter(s => s.status === "OPEN").length), icon: CircleDot },
          { k: "Today", v: String(todayWib(items, now)), icon: CalendarDays },
        ].map(({ k, v, icon: Icon, good }) => <div key={k} className="min-w-0">
          <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[.12em] text-[var(--ha-faint)]"><Icon size={11}/>{k}</div>
          <div className={"mt-0.5 truncate text-[18px] font-bold tabular-nums " + (good ? "text-[var(--ha-bull)]" : "")}>{v}</div>
        </div>)}
      </div>
    </div>
    <div className="mt-2 flex items-center gap-1.5 text-[11px] text-[var(--ha-faint)]"><Clock3 size={12} className="text-[var(--ha-cyan)]"/><b className="text-[var(--ha-muted)]">Automatic market monitoring</b> · {st.closed} closed signals</div>
    {note && <div className="mt-1 text-[10px] text-[var(--ha-faint)]">{note}</div>}
  </section>;
}

/** The most recent profitable signals, shown big. */
function WinStrip({ items, usd }: { items: FeedSignal[]; usd: Usd }) {
  const wins = items.filter(s => isClosed(s) && (s.resultR ?? 0) > 0)
    .sort((a, b) => Date.parse(b.closedAt ?? "") - Date.parse(a.closedAt ?? "")).slice(0, 8);
  if (!wins.length) return null;
  return <section>
    <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold"><Flame size={15} className="text-[var(--ha-bull)]"/>Recent Profits</div>
    <div className="flex snap-x gap-3 overflow-x-auto pb-1">
      {wins.map(s => <div key={s.id} className="min-w-[190px] snap-start rounded-xl border border-[rgba(31,196,127,.35)] bg-[linear-gradient(160deg,rgba(31,196,127,.16),rgba(31,196,127,.03))] px-4 py-3 shadow-[0_0_30px_-12px_rgba(31,196,127,.6)]">
        <div className="flex items-center gap-2">
          <CoinIcon symbol={s.symbol} size={22}/>
          <span className="font-semibold">{base(s.symbol)}</span>
          <span className={"ml-auto text-[10px] font-bold tracking-wider " + (s.side === "LONG" ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{s.side}</span>
        </div>
        <div className="mt-2 text-[26px] font-bold leading-none tabular-nums text-[var(--ha-bull)] [text-shadow:0_0_18px_rgba(31,196,127,.5)]">{formatUsd(usd(s))}</div>
        <div className="mt-1.5 text-[11px] text-[var(--ha-muted)]">{s.resultPct !== null ? `+${s.resultPct.toFixed(2)}% harga` : ""}{days(s) ? ` · ${days(s)}` : ""}</div>
      </div>)}
    </div>
  </section>;
}

/** Equity curve in dollars plus a per-pair breakdown. */
function ResultsPanel({ items, usd }: { items: FeedSignal[]; usd: Usd }) {
  const closed = items.filter(s => isClosed(s) && s.closedAt).sort((a, b) => Date.parse(a.closedAt!) - Date.parse(b.closedAt!));
  if (!closed.length) return null;
  const curve = closed.reduce<number[]>((acc, s) => { acc.push((acc[acc.length - 1] ?? 0) + usd(s)); return acc; }, []);
  const run = curve[curve.length - 1] ?? 0;
  const lo = Math.min(0, ...curve), hi = Math.max(0, ...curve), span = hi - lo || 1;
  const W = 600, Ht = 120;
  const x = (i: number) => (closed.length === 1 ? W : (i / (closed.length - 1)) * W);
  const y = (v: number) => Ht - ((v - lo) / span) * Ht;
  const path = curve.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const pairs = new Map<string, { n: number; w: number; usd: number }>();
  for (const s of closed) {
    const p = pairs.get(s.symbol) ?? { n: 0, w: 0, usd: 0 };
    p.n++; if ((s.resultR ?? 0) > 0) p.w++; p.usd += usd(s);
    pairs.set(s.symbol, p);
  }
  const rows = [...pairs.entries()].sort((a, b) => b[1].usd - a[1].usd);
  return <div className="grid gap-4 border-b border-[var(--ha-line)] px-4 py-4 lg:grid-cols-[1.4fr_1fr]">
    <div>
      <div className="text-[12px] font-semibold text-[var(--ha-muted)]">Hasil di journey {money(JOURNEY.start)} ({closed.length} sinyal)</div>
      <svg viewBox={`0 0 ${W} ${Ht}`} preserveAspectRatio="none" className="mt-2 h-[120px] w-full" role="img" aria-label="Perjalanan hasil dalam dolar">
        <defs><linearGradient id="eq" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--ha-bull)" stopOpacity=".35"/><stop offset="1" stopColor="var(--ha-bull)" stopOpacity="0"/></linearGradient></defs>
        <line x1="0" x2={W} y1={y(0)} y2={y(0)} stroke="var(--ha-line-strong)" strokeDasharray="4 4"/>
        {run > 0 && <path d={`${path} L${W},${y(0)} L0,${y(0)} Z`} fill="url(#eq)"/>}
        <path d={path} fill="none" stroke={run >= 0 ? "var(--ha-bull)" : "var(--ha-muted)"} strokeWidth="2.5" vectorEffect="non-scaling-stroke"/>
      </svg>
      <Link href="/track-record" className="mt-2 inline-block text-[12px] font-semibold text-[var(--ha-cyan)] hover:underline">Halaman track record publik →</Link>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[12px]">
        <thead className="text-[10px] uppercase tracking-[.12em] text-[var(--ha-faint)]"><tr><th className="py-1.5">Pair</th><th>Sinyal</th><th>Profit</th><th className="text-right">Hasil</th></tr></thead>
        <tbody>{rows.map(([sym, p]) => <tr key={sym} className="border-t border-[var(--ha-line)]">
          <td className="py-1.5 font-semibold">{base(sym)}</td>
          <td className="tabular-nums">{p.n}</td>
          <td className="tabular-nums">{p.w}</td>
          <td className={"text-right font-semibold tabular-nums " + (p.usd > 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-muted)]")}>{formatUsd(p.usd)}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </div>;
}

function Status({ s, now }: { s: FeedSignal; now: number }) {
  if (s.status === "PENDING") {
    const left = minutesLeft(s.validUntil, now);
    return <span className="inline-flex flex-col text-[var(--ha-warn)]">
      <span className="inline-flex items-center gap-1.5"><CircleDot size={12}/>Pending</span>
      <span className="text-[11px] tabular-nums opacity-90">{pendingValidityText({ side: s.side, entry: s.entry, stop: s.stop, validUntil: s.validUntil })}{left !== null ? ` · ${left} mnt` : ""}</span>
    </span>;
  }
  if (s.status === "OPEN") return <span className="inline-flex flex-col text-[var(--ha-cyan)]">
    <span className="inline-flex items-center gap-1.5"><span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--ha-cyan)] opacity-60"/><span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--ha-cyan)]"/></span>Active</span>
    {s.exitLevel !== null && s.engine === "trend-d1" && <span className="text-[11px] tabular-nums text-[var(--ha-muted)]">Exit jika close harian {s.side === "LONG" ? "<" : ">"} {formatPrice(s.exitLevel)}</span>}
    {s.engine !== "trend-d1" && <span className="text-[11px] tabular-nums text-[var(--ha-muted)]">{stopPhaseLabel(s.stopPhase)} {formatPrice(liveStop(s))}</span>}
  </span>;
  if (s.status === "EXPIRED") return <span className="text-[var(--ha-faint)]">{cancelReasonLabel(s.cancelReason)}</span>;
  const win = (s.resultR ?? 0) > 0;
  const label = win ? (s.exitReason === "target" || (s.status === "WIN" && s.takeProfit !== null) ? "Target tercapai" : "Profit diamankan")
    : s.exitReason === "channel" || s.exitReason === "trail" ? "Exit trailing" : s.exitReason === "time" ? "Waktu habis" : "Stop loss";
  return <span className={win ? "font-semibold text-[var(--ha-bull)]" : "text-[var(--ha-faint)]"}>{label}{days(s) ? <span className="block text-[11px] font-normal opacity-80">{days(s)}</span> : null}</span>;
}

function StopCell({ s }: { s: FeedSignal }) {
  const stop = liveStop(s);
  const moved = Math.abs(stop - s.stop) > Math.abs(s.entry) * 1e-6;
  return <span className="inline-flex flex-col">
    <span className="font-semibold tabular-nums text-[var(--ha-bear)]">{formatPrice(stop)}</span>
    <span className="text-[11px] text-[var(--ha-faint)]">{stopPhaseLabel(s.stopPhase)}{s.stopUpdatedAt ? ` · ${fmtTime(s.stopUpdatedAt)}` : ""}</span>
    {moved && <span className="text-[10px] tabular-nums text-[var(--ha-faint)]">awal {formatPrice(s.stop)}</span>}
  </span>;
}

function Pnl({ s, usd, price, equity }: { s: FeedSignal; usd: Usd; price?: number | null; equity: number | null }) {
  if (s.status === "OPEN" && price != null) {
    const value = openPnl(s, price, equity);
    if (value != null) {
      const r = value.r;
      const v = value.total;
      const tone = r > 0 ? "text-[var(--ha-bull)]" : r < 0 ? "text-[var(--ha-bear)]" : "text-[var(--ha-muted)]";
      return <span className="inline-flex flex-col items-end md:items-start">
        <span className={"text-[13px] font-semibold tabular-nums " + tone}>{formatUsd(v)}</span>
        <span className={"text-[11px] tabular-nums " + tone}>{formatR(r)} · {formatPrice(price)}</span>
      </span>;
    }
  }
  if (!isClosed(s) || s.resultR === null) return <span className="text-[var(--ha-faint)]">—</span>;
  const v = usd(s);
  const tone = v > 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)] opacity-70";
  const weight = v > 0 ? "text-[17px] font-bold [text-shadow:0_0_14px_rgba(31,196,127,.45)]" : "text-[13px]";
  return <span className="inline-flex flex-col items-end md:items-start">
    <span className={"tabular-nums " + weight + " " + tone}>{formatUsd(v)}</span>
    <span className={"text-[11px] tabular-nums " + tone}>{formatR(s.resultR)}{s.resultPct !== null ? ` · ${s.resultPct > 0 ? "+" : ""}${s.resultPct.toFixed(2)}%` : ""}</span>
    <span className="text-[11px] tabular-nums text-[var(--ha-faint)]">Exit {s.exitPrice !== null ? formatPrice(s.exitPrice) : "—"}{s.closedAt ? ` · ${fmtTime(s.closedAt)}` : ""}</span>
  </span>;
}

/** Position size for the chosen risk, with the leverage that needs (never above MAX_LEVERAGE). */
function SizeCell({ s, risk }: { s: FeedSignal; risk: number }) {
  const lev = leverageForRisk(s, risk);
  return <span className="inline-flex flex-col">
    <span className="font-medium text-[var(--ha-ink)]">{sizeLabel(s, risk)}</span>
    <span className={"text-[11px] " + (lev ? "text-[var(--ha-faint)]" : "text-[var(--ha-warn)]")}>
      SL {stopDistancePct(s).toLocaleString("id-ID", { maximumFractionDigits: 2 })}% · {lev ? `lev ${lev}x` : `butuh > ${MAX_LEVERAGE}x, kecilkan risiko`}
    </span>
  </span>;
}

/** "Follow this signal": the user marks they are taking it. */
function Follow({ s, onChange }: { s: FeedSignal; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const active = s.status === "PENDING" || s.status === "OPEN";
  async function toggle() {
    setBusy(true);
    const db = createClient();
    const { data: { user } } = await db.auth.getUser();
    if (user) {
      if (s.following) await db.from("signal_follows").delete().eq("signal_id", s.id).eq("user_id", user.id);
      else await db.from("signal_follows").insert({ signal_id: s.id, user_id: user.id });
    }
    setBusy(false);
    onChange();
  }
  const count = <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ha-faint)]"><Users size={12}/>{s.followers} mengikuti</span>;
  if (!active) return s.followers ? count : null;
  return <div className="flex flex-col items-start gap-1">
    <button type="button" onClick={e => { e.stopPropagation(); void toggle(); }} disabled={busy} aria-pressed={s.following}
      className={"inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[12px] font-semibold transition disabled:opacity-50 " +
        (s.following ? "border-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)] text-[var(--ha-cyan)]" : "border-[var(--ha-line-strong)] text-[var(--ha-ink)] hover:border-[var(--ha-cyan)]")}>
      {busy ? <Loader2 size={12} className="animate-spin"/> : s.following ? <Check size={12}/> : <UserPlus size={12}/>}
      {s.following ? "Diikuti" : "Ikuti"}
    </button>
    {count}
  </div>;
}

/** Keep mobile status independent of long desktop validity instructions. */
function MobileStatus({ s, now }: { s: FeedSignal; now: number }) {
  if (s.status === "PENDING") {
    const left = now > 0 ? minutesLeft(s.validUntil, now) : null;
    return <span className="inline-flex flex-col items-end gap-0.5 text-[var(--ha-warn)]">
      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-[rgba(245,185,66,.28)] px-1.5 py-0.5 text-[10px] font-semibold leading-4"><CircleDot size={10} className="shrink-0"/>Pending</span>
      {left !== null && <span className="whitespace-nowrap text-[10px] tabular-nums leading-4 text-[var(--ha-faint)]">{left > 0 ? `${left} mnt tersisa` : "Batas waktu lewat"}</span>}
    </span>;
  }
  if (s.status === "EXPIRED") return <span className="inline-flex items-center whitespace-nowrap rounded-md border border-[var(--ha-line)] px-1.5 py-0.5 text-[10px] font-semibold leading-4 text-[var(--ha-faint)]">Cancelled</span>;
  if (s.status === "OPEN") return <span className="inline-flex items-center gap-1 whitespace-nowrap text-[10px] font-semibold text-[var(--ha-cyan)]"><CircleDot size={10} className="shrink-0"/>Active</span>;
  return null;
}

/** Phone layout: one card per signal, result first. */
function MobileSignal({ s, usd, now, follow, price, equity, onOpen }: { s: FeedSignal; usd: Usd; now: number; follow: React.ReactNode; price: number | null; equity: number | null; onOpen: () => void }) {
  const win = isClosed(s) && (s.resultR ?? 0) > 0, loss = isClosed(s) && !win;
  return <li onClick={onOpen} className={"cursor-pointer px-3 py-3.5 active:bg-[var(--ha-panel-2)] " + (win ? "bg-[linear-gradient(90deg,rgba(31,196,127,.14),transparent_75%)] shadow-[inset_3px_0_0_var(--ha-bull)]" : loss ? "opacity-75" : "")}>
    <div className="flex items-start gap-2.5">
      <div className="mt-0.5 shrink-0"><CoinIcon symbol={s.symbol} size={32}/></div>
      <div className="min-w-0 flex-1">
        <Link href={`/signals/${s.id}`} onClick={e => e.stopPropagation()} className="flex items-center gap-2">
          <b className="text-[15px]">{base(s.symbol)}</b>
          <span className={"rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wider " + (s.side === "LONG" ? "bg-[var(--ha-bull-soft)] text-[var(--ha-bull)]" : "bg-[var(--ha-bear-soft)] text-[var(--ha-bear)]")}>{s.side}</span>
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[10px] text-[var(--ha-faint)]"><span className="shrink-0 whitespace-nowrap"><EngineTag engine={s.engine}/></span><span className="whitespace-nowrap tabular-nums">{fmtTime(s.signalAt)}</span></div>
        {s.status === "EXPIRED" && s.closedAt && <div className="text-[11px] text-[var(--ha-faint)]">Batal {fmtTime(s.closedAt)} WIB</div>}
      </div>
      <div className="max-w-[45%] shrink-0 text-right">{(isClosed(s) || s.status === "OPEN") && <Pnl s={s} usd={usd} price={price} equity={equity}/>}<div><MobileStatus s={s} now={now}/></div></div>
    </div>
    {s.status === "EXPIRED" && <p className="mt-2 text-[10px] leading-4 text-[var(--ha-faint)]">{cancelReasonLabel(s.cancelReason)}</p>}
    <dl className="mt-3 grid grid-cols-3 gap-2 text-[12px]">
      <div className="rounded-lg bg-[var(--ha-bg)] px-2.5 py-1.5"><dt className="text-[10px] uppercase tracking-wider text-[var(--ha-faint)]">Entry</dt><dd className="font-semibold tabular-nums">{formatPrice(s.entry)}</dd></div>
      <div className="rounded-lg bg-[var(--ha-bg)] px-2.5 py-1.5"><dt className="text-[10px] uppercase tracking-wider text-[var(--ha-faint)]">Target</dt>
        <dd className="font-semibold tabular-nums text-[var(--ha-bull)]">{s.takeProfit !== null ? formatPrice(s.takeProfit) : <span className="text-[var(--ha-cyan)]">Trailing</span>}</dd></div>
      <div className="rounded-lg bg-[var(--ha-bg)] px-2.5 py-1.5"><dt className="text-[10px] uppercase tracking-wider text-[var(--ha-faint)]">{stopPhaseLabel(s.stopPhase)}</dt><dd className="font-semibold tabular-nums text-[var(--ha-bear)]">{formatPrice(liveStop(s))}</dd></div>
    </dl>
    {price !== null && (s.status === "OPEN" || s.status === "PENDING") && <div className="mt-2.5"><ProgressMeter s={{ ...s, stop: liveStop(s) }} price={price}/></div>}
    <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[var(--ha-faint)]">
      <span className="min-w-0">{isClosed(s) ? <Status s={s} now={now}/> : <>Ukuran {sizeLabel(s, JOURNEY.riskPct)} · SL {stopDistancePct(s).toLocaleString("id-ID", { maximumFractionDigits: 2 })}%</>}</span>
      {follow}
    </div>
  </li>;
}

/** One card per signal category with its own live record, so nobody mixes them up. */
function Categories({ items, usd, onPick }: { items: FeedSignal[]; usd: Usd; onPick: (c: Cat) => void }) {
  return <section className="grid gap-2 md:grid-cols-3 md:gap-3">
    {LIVE_ENGINES.map(id => {
      const e = ENGINES[id], mine = items.filter(s => s.engine === id), st = feedStats(mine);
      const total = mine.filter(isClosed).reduce((sum, s) => sum + usd(s), 0);
      return <button key={id} type="button" onClick={() => onPick(id)} className="ha-panel px-4 py-3 text-left transition hover:border-[var(--ha-cyan)]">
        <div className="flex items-center gap-2"><EngineTag engine={id}/><b className="text-[14px]">{e.name}</b><span className="ml-auto text-[11px] text-[var(--ha-faint)]">{e.perDay}</span></div>
        <p className="mt-1.5 text-[12px] leading-5 text-[var(--ha-muted)]">{e.style}</p>
        <div className="mt-2 flex items-center gap-3 text-[12px] tabular-nums text-[var(--ha-faint)]">
          <span>{st.closed} selesai</span><span>{st.winRate === null ? "win rate —" : `win ${st.winRate}%`}</span><span>{st.active} berjalan</span>
          {st.closed > 0 && <span className={"ml-auto font-semibold " + (total > 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-muted)]")}>{formatUsd(total)}</span>}
        </div>
      </button>;
    })}
  </section>;
}

export default function SignalFeedTable() {
  const feed = useSignalFeed(30_000);
  const [filter, setFilter] = useState<Filter>("all");
  const [expanded, setExpanded] = useState(false);
  const [cat, setCat] = useState<Cat>("all");
  const [side, setSide] = useState<SideF>("all");
  const [sym, setSym] = useState<string | null>(null);
  const router = useRouter();
  // Radar heatmap links here with ?symbol=XYZUSDT to show that coin's signals.
  useEffect(() => {
    const t = window.setTimeout(() => {
      const q = new URLSearchParams(window.location.search).get("symbol");
      if (q && /^[A-Z0-9]{2,24}USDT$/.test(q)) setSym(q);
    }, 0);
    return () => window.clearTimeout(t);
  }, []);
  const live = useMemo(() => [...new Set(feed.items.filter(s => s.status === "PENDING" || s.status === "OPEN").map(s => s.symbol))], [feed.items]);
  const snapshot = useLivePriceSnapshot(live);
  const prices = snapshot.prices;
  const [now, setNow] = useState(0);
  useEffect(() => { const tick = () => setNow(Date.now()); const t0 = window.setTimeout(tick, 0); const t = window.setInterval(tick, 30_000); return () => { window.clearTimeout(t0); window.clearInterval(t); }; }, []);
  const j = useMemo(() => journey(feed.items), [feed.items]);
  const usd: Usd = s => j.byId.get(s.id) ?? 0;
  const items = useMemo(() => cat === "all" ? feed.items : feed.items.filter(s => s.engine === cat), [cat, feed.items]);
  const rows = items.filter(s => (side === "all" || s.side === side) && (!sym || s.symbol === sym)).filter(s => filter === "all" ? true
    : filter === "pending" ? s.status === "PENDING"
    : filter === "active" ? s.status === "OPEN"
    : filter === "cancelled" ? s.status === "EXPIRED"
    : isClosed(s));
  const visibleRows = expanded ? rows : rows.slice(0, 20);
  const { loading, error } = feed;

  return <main className="min-w-0">
    <header className="sticky top-14 z-30 flex items-center gap-3 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] px-4 py-3 backdrop-blur-xl lg:top-0 lg:px-6">
      <div>
        <h1 className="sr-only lg:not-sr-only text-[18px] font-semibold tracking-tight">Signal</h1>
        <p className="text-[11px] text-[var(--ha-faint)]">Intraday, swing & trend · Monitored 24/7</p>
      </div>
      <div className="ml-auto flex items-center gap-2">
        <button type="button" onClick={feed.reload} title="Refresh" className="rounded-lg border border-[var(--ha-line)] p-2 text-[var(--ha-muted)] hover:text-[var(--ha-ink)]"><RefreshCw size={15}/></button>
        <span className="hidden lg:block"><SignalBell/></span>
      </div>
    </header>

    <nav aria-label="Kategori sinyal" className="ha-no-scrollbar flex gap-1 overflow-x-auto border-b border-[var(--ha-line)] px-3 md:px-4 lg:px-6">
      {(["all", ...LIVE_ENGINES] as Cat[]).map(c => <button key={c} type="button" onClick={() => { setCat(c); setExpanded(false); }} aria-current={cat === c ? "page" : undefined}
        className={"shrink-0 border-b-2 px-3 py-2.5 text-[13px] font-semibold transition " + (cat === c ? "border-[var(--ha-cyan)] text-[var(--ha-ink)]" : "border-transparent text-[var(--ha-faint)] hover:text-[var(--ha-muted)]")}>
        {c === "all" ? "All" : ENGINES[c].name}
        {c !== "all" && <span className="ml-1.5 text-[11px] font-normal tabular-nums text-[var(--ha-faint)]">{feed.items.filter(s => s.engine === c && (s.status === "PENDING" || s.status === "OPEN")).length || ""}</span>}
      </button>)}
    </nav>

    <div className="mx-auto max-w-[1400px] space-y-4 px-3 py-4 md:px-4 md:py-5 lg:px-6">
      <Hero
        items={items}
        all={feed.items}
        usd={usd}
        now={now}
        cat={cat}
        prices={prices}
        stale={snapshot.stale}
        hasFeed={feed.updatedAt !== null}
        ready={!loading && !error && feed.updatedAt !== null &&
          now - feed.updatedAt < 90_000}
      />
      <WinStrip items={items} usd={usd}/>

      <section className="ha-panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--ha-line)] px-4 py-3">
          <div className="ha-seg">{(["all", "pending", "active", "closed", "cancelled"] as Filter[]).map(f => <button key={f} type="button" aria-pressed={filter === f} onClick={() => { setFilter(f); setExpanded(false); }}>{FILTER_LABEL[f]}</button>)}</div>
          <div className="ha-seg">{(["all", "LONG", "SHORT"] as SideF[]).map(f => <button key={f} type="button" aria-pressed={side === f} onClick={() => { setSide(f); setExpanded(false); }}>{f === "all" ? "Long & Short" : f === "LONG" ? "Long" : "Short"}</button>)}</div>
          {sym && <button type="button" onClick={() => { setSym(null); setExpanded(false); }} className="inline-flex items-center gap-1 rounded-lg border border-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)] px-2 py-1 text-[12px] font-semibold text-[var(--ha-cyan)]">{base(sym)}<X size={12}/></button>}
          <span className="ml-auto text-[12px] tabular-nums text-[var(--ha-faint)]">{visibleRows.length}/{rows.length} sinyal</span>
        </div>
        {filter === "closed" && <ResultsPanel items={items} usd={usd}/>}
        {error && <p className="px-4 py-10 text-center text-[13px] text-[var(--ha-muted)]">{error}</p>}
        {!error && !rows.length && <div className="px-4 py-12 text-center">
          <p className="text-[14px] font-medium">{loading ? "Memuat sinyal…" : "Belum ada sinyal di sini."}</p>
          {!loading && <p className="mx-auto mt-1 max-w-md text-[12px] leading-5 text-[var(--ha-faint)]">Entry baru muncul setelah candle 15 menit, 4 jam, atau harian ditutup. Stop posisi yang sudah jalan dipantau tiap menit.</p>}
        </div>}
        {rows.length > 0 && <ul className="divide-y divide-[var(--ha-line)] md:hidden">
          {visibleRows.map(s => <MobileSignal key={s.id} s={s} usd={usd} now={now} equity={entryBalance(s, j)} price={prices.get(s.symbol) ?? null} onOpen={() => router.push(`/signals/${s.id}`)} follow={<Follow s={s} onChange={() => void feed.reload()}/>}/>)}
        </ul>}
        {rows.length > 0 && <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[1080px] text-left text-[13px]">
            <thead className="text-[11px] uppercase tracking-[.12em] text-[var(--ha-faint)]">
              <tr className="border-b border-[var(--ha-line)]">
                {["Waktu (WIB)", "Kategori", "Pair", "Posisi", "Entry", "Target", "Stop", `Ukuran · risiko ${JOURNEY.riskPct.toLocaleString("id-ID")}%`, "Status", "Hasil", ""].map((h, i) => <th key={i} className="px-4 py-3 font-semibold">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {visibleRows.map(s => {
                const win = isClosed(s) && (s.resultR ?? 0) > 0, loss = isClosed(s) && !win;
                return <tr key={s.id} onClick={() => router.push(`/signals/${s.id}`)} className={"cursor-pointer border-b border-[var(--ha-line)] last:border-b-0 transition hover:bg-[var(--ha-panel-2)] " +
                  (win ? "bg-[linear-gradient(90deg,rgba(31,196,127,.13),transparent_70%)] shadow-[inset_3px_0_0_var(--ha-bull)]" : loss ? "text-[var(--ha-muted)]" : "hover:bg-[var(--ha-panel-2)]")}>
                  <td className="px-4 py-3.5 text-[12px] text-[var(--ha-muted)] tabular-nums">{fmtTime(s.signalAt)}</td>
                  <td className="px-4 py-3.5"><EngineTag engine={s.engine}/></td>
                  <td className="px-4 py-3.5"><Link href={`/signals/${s.id}`} onClick={e => e.stopPropagation()} className="flex items-center gap-2 hover:text-[var(--ha-cyan)]">
                    <CoinIcon symbol={s.symbol} size={22}/><b className={loss ? "font-semibold" : ""}>{base(s.symbol)}/USDT</b></Link></td>
                  <td className={"px-4 py-3.5 font-bold tracking-wider " + (loss ? "opacity-70 " : "") + (s.side === "LONG" ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{s.side}</td>
                  <td className="px-4 py-3.5 tabular-nums">{formatPrice(s.entry)}</td>
                  <td className="px-4 py-3.5 tabular-nums">{s.takeProfit !== null
                    ? <span className="text-[var(--ha-bull)]">{formatPrice(s.takeProfit)}</span>
                    : <span className="inline-flex flex-col"><span className="font-medium text-[var(--ha-cyan)]">Trailing</span><span className="text-[11px] text-[var(--ha-faint)]">ikut tren</span></span>}</td>
                  <td className="px-4 py-3.5"><StopCell s={s}/></td>
                  <td className="px-4 py-3.5 tabular-nums"><SizeCell s={s} risk={JOURNEY.riskPct}/></td>
                  <td className="px-4 py-3.5"><Status s={s} now={now}/>{prices.has(s.symbol) && (s.status === "OPEN" || s.status === "PENDING") && <div className="mt-1.5 w-[170px]"><ProgressMeter s={{ ...s, stop: liveStop(s) }} price={prices.get(s.symbol)!}/></div>}</td>
                  <td className="px-4 py-3.5"><Pnl s={s} usd={usd} price={prices.get(s.symbol) ?? null} equity={entryBalance(s, j)}/></td>
                  <td className="px-4 py-3.5">{<Follow s={s} onChange={() => void feed.reload()}/>}</td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>}
        {rows.length > 20 && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(v => !v)} className="flex w-full items-center justify-center gap-2 border-t border-[var(--ha-line)] px-4 py-3 text-[12px] font-semibold text-[var(--ha-cyan)] hover:bg-[var(--ha-panel-2)]">
          {expanded ? "Tampilkan lebih sedikit" : `Tampilkan ${rows.length - 20} sinyal lainnya`}
          <span aria-hidden="true" className={"transition-transform " + (expanded ? "rotate-180" : "")}>⌄</span>
        </button>}
      </section>
      {cat === "all" && <Categories items={feed.items} usd={usd} onPick={c => { setCat(c); setExpanded(false); }}/>}
      <p className="text-[11px] leading-5 text-[var(--ha-faint)]">
        Not financial advice.
      </p>
    </div>
  </main>;
}
