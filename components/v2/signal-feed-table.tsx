"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Archive, CalendarDays, Check, CircleDot, Clock3, Flame, Loader2, RefreshCw, Sparkles, Trophy, UserPlus, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ENGINES, LIVE_ENGINES, MAX_LEVERAGE, feedStats, leverageForRisk, minutesLeft, sizeLabel, stopDistancePct, wibTime, type FeedSignal } from "@/lib/trading/v2/signal-feed";
import { compactCapital, formatUsd, pnlUsd, type Stake } from "@/lib/trading/v2/stake";
import SignalBell from "./signal-bell";
import CoinIcon from "./coin-icon";
import { StakeControl, useStake } from "./use-stake";
import { fetchEngineFeed, formatPrice, useSignalFeed } from "./use-signal-feed";

type Filter = "all" | "active" | "closed";
type Cat = "all" | (typeof LIVE_ENGINES)[number] | "archive";
type SideF = "all" | "LONG" | "SHORT";
const FILTER_LABEL: Record<Filter, string> = { all: "Semua", active: "Berjalan", closed: "Hasil" };
const CLOSED = new Set(["WIN", "LOSS", "TIMEOUT"]);
const isClosed = (s: FeedSignal) => CLOSED.has(s.status) && s.resultR !== null;
const base = (sym: string) => sym.replace(/USDT$/, "");
/** How long the trade was open: "5 jam", "3 hari". */
const days = (s: FeedSignal) => {
  if (!s.closedAt || !s.filledAt) return null;
  const h = (Date.parse(s.closedAt) - Date.parse(s.filledAt)) / 3_600_000;
  return h < 24 ? `${Math.max(1, Math.round(h))} jam` : `${Math.round(h / 24)} hari`;
};

const termTf = (tf: string) => (["15m", "4h", "1d"].includes(tf) ? tf : "1h");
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

/** Next scan: the intraday engine checks after every 15-minute candle (2 minutes past). */
function nextScan(now: number) {
  const Q = 15 * 60_000, at = Math.floor(now / Q) * Q + 2 * 60_000;
  const next = at > now ? at : at + Q;
  return `${Math.max(1, Math.round((next - now) / 60_000))} mnt`;
}

function Hero({ items, stake, setStake, now, archive }: { items: FeedSignal[]; stake: Stake; setStake: (s: Stake) => void; now: number; archive: boolean }) {
  const closed = items.filter(isClosed);
  const st = feedStats(items);
  const total = closed.reduce((sum, s) => sum + pnlUsd(s.resultR, stake), 0);
  const best = closed.reduce<FeedSignal | null>((b, s) => (s.resultR ?? 0) > (b?.resultR ?? 0) ? s : b, null);
  return <section className="relative overflow-hidden rounded-2xl border border-[var(--ha-line-strong)] bg-[radial-gradient(120%_140%_at_0%_0%,rgba(34,200,245,.14),transparent_55%),radial-gradient(90%_120%_at_100%_100%,rgba(31,196,127,.12),transparent_60%),var(--ha-surface)] p-4 md:p-5 lg:p-6">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-[.16em] text-[var(--ha-faint)]">{archive ? "Arsip · total hasil" : "Total hasil untuk modalmu"}</div>
        {closed.length ? <div className={"mt-1 text-[40px] font-bold leading-none tracking-tight tabular-nums lg:text-[48px] " + (total > 0 ? "text-[var(--ha-bull)] [text-shadow:0_0_28px_rgba(31,196,127,.45)]" : "text-[var(--ha-ink)]")}>
            {formatUsd(total)}</div>
          : <div className="mt-1 text-[28px] font-bold leading-tight tracking-tight lg:text-[32px]">Menunggu sinyal pertama</div>}
        <div className="mt-2 text-[13px] text-[var(--ha-muted)]">
          {closed.length ? <>dari {closed.length} sinyal selesai · simulasi modal {compactCapital(stake.capital)}, risiko {stake.riskPct.toLocaleString("id-ID")}% per sinyal</>
            : <span className="inline-flex items-center gap-1.5"><Clock3 size={14} className="text-[var(--ha-cyan)]"/>Pemindaian berikutnya dalam <b className="text-[var(--ha-ink)]">{nextScan(now)}</b></span>}
        </div>
      </div>
      <StakeControl stake={stake} onChange={setStake}/>
    </div>
    <div className="mt-4 grid grid-cols-2 gap-2 md:mt-5 md:grid-cols-4 md:gap-3">
      {[
        { k: "Win rate", v: st.winRate === null ? "—" : `${st.winRate}%`, hint: st.closed ? `${st.wins} profit dari ${st.closed}` : "Belum ada sinyal selesai", icon: Trophy },
        { k: "Profit terbesar", v: best ? formatUsd(pnlUsd(best.resultR, stake)) : "—", hint: best ? `${base(best.symbol)} ${best.side === "LONG" ? "long" : "short"}` : "Muncul setelah ada profit", icon: Flame, good: Boolean(best) },
        { k: "Sedang berjalan", v: String(st.active), hint: st.active ? "Posisi terbuka sekarang" : "Tidak ada posisi terbuka", icon: CircleDot },
        archive ? { k: "Sinyal selesai", v: String(st.closed), hint: "Stop atau target", icon: Sparkles }
          : { k: "Sinyal hari ini", v: String(todayWib(items, now)), hint: `Scan berikutnya ${nextScan(now)}`, icon: CalendarDays },
      ].map(({ k, v, hint, icon: Icon, good }) => <div key={k} className="rounded-xl border border-[var(--ha-line)] bg-[rgba(3,9,15,.45)] px-4 py-3">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]"><Icon size={12}/>{k}</div>
        <div className={"mt-1 text-[22px] font-bold tabular-nums " + (good ? "text-[var(--ha-bull)]" : "")}>{v}</div>
        <div className="truncate text-[11px] text-[var(--ha-faint)]">{hint}</div>
      </div>)}
    </div>
  </section>;
}

/** The most recent profitable signals, shown big. */
function WinStrip({ items, stake }: { items: FeedSignal[]; stake: Stake }) {
  const wins = items.filter(s => isClosed(s) && (s.resultR ?? 0) > 0)
    .sort((a, b) => Date.parse(b.closedAt ?? "") - Date.parse(a.closedAt ?? "")).slice(0, 8);
  if (!wins.length) return null;
  return <section>
    <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold"><Flame size={15} className="text-[var(--ha-bull)]"/>Profit terbaru</div>
    <div className="flex snap-x gap-3 overflow-x-auto pb-1">
      {wins.map(s => <div key={s.id} className="min-w-[190px] snap-start rounded-xl border border-[rgba(31,196,127,.35)] bg-[linear-gradient(160deg,rgba(31,196,127,.16),rgba(31,196,127,.03))] px-4 py-3 shadow-[0_0_30px_-12px_rgba(31,196,127,.6)]">
        <div className="flex items-center gap-2">
          <CoinIcon symbol={s.symbol} size={22}/>
          <span className="font-semibold">{base(s.symbol)}</span>
          <span className={"ml-auto text-[10px] font-bold tracking-wider " + (s.side === "LONG" ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{s.side}</span>
        </div>
        <div className="mt-2 text-[26px] font-bold leading-none tabular-nums text-[var(--ha-bull)] [text-shadow:0_0_18px_rgba(31,196,127,.5)]">{formatUsd(pnlUsd(s.resultR, stake))}</div>
        <div className="mt-1.5 text-[11px] text-[var(--ha-muted)]">{s.resultPct !== null ? `+${s.resultPct.toFixed(2)}% harga` : ""}{days(s) ? ` · ${days(s)}` : ""}</div>
      </div>)}
    </div>
  </section>;
}

/** Equity curve in dollars plus a per-pair breakdown. */
function ResultsPanel({ items, stake }: { items: FeedSignal[]; stake: Stake }) {
  const closed = items.filter(s => isClosed(s) && s.closedAt).sort((a, b) => Date.parse(a.closedAt!) - Date.parse(b.closedAt!));
  if (!closed.length) return null;
  let run = 0;
  const curve = closed.map(s => (run += pnlUsd(s.resultR, stake)));
  const lo = Math.min(0, ...curve), hi = Math.max(0, ...curve), span = hi - lo || 1;
  const W = 600, Ht = 120;
  const x = (i: number) => (closed.length === 1 ? W : (i / (closed.length - 1)) * W);
  const y = (v: number) => Ht - ((v - lo) / span) * Ht;
  const path = curve.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const pairs = new Map<string, { n: number; w: number; usd: number }>();
  for (const s of closed) {
    const p = pairs.get(s.symbol) ?? { n: 0, w: 0, usd: 0 };
    p.n++; if ((s.resultR ?? 0) > 0) p.w++; p.usd += pnlUsd(s.resultR, stake);
    pairs.set(s.symbol, p);
  }
  const rows = [...pairs.entries()].sort((a, b) => b[1].usd - a[1].usd);
  return <div className="grid gap-4 border-b border-[var(--ha-line)] px-4 py-4 lg:grid-cols-[1.4fr_1fr]">
    <div>
      <div className="text-[12px] font-semibold text-[var(--ha-muted)]">Perjalanan modal ({closed.length} sinyal)</div>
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
      <span className="inline-flex items-center gap-1.5"><CircleDot size={12}/>Menunggu entry</span>
      {s.validUntil && <span className="text-[11px] tabular-nums opacity-90">s/d {wibTime(s.validUntil)} WIB{left !== null ? ` · ${left} mnt` : ""}</span>}
    </span>;
  }
  if (s.status === "OPEN") return <span className="inline-flex flex-col text-[var(--ha-cyan)]">
    <span className="inline-flex items-center gap-1.5"><span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--ha-cyan)] opacity-60"/><span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--ha-cyan)]"/></span>Berjalan</span>
    {s.exitLevel !== null && s.engine === "trend-d1" && <span className="text-[11px] tabular-nums text-[var(--ha-muted)]">Exit jika close harian {s.side === "LONG" ? "<" : ">"} {formatPrice(s.exitLevel)}</span>}
    {s.exitLevel !== null && s.engine === "swing-4h" && <span className="text-[11px] tabular-nums text-[var(--ha-muted)]">Stop trailing {formatPrice(s.exitLevel)}</span>}
  </span>;
  if (s.status === "EXPIRED") return <span className="text-[var(--ha-faint)]">Tidak tereksekusi</span>;
  const win = (s.resultR ?? 0) > 0;
  const label = win ? (s.exitReason === "target" || (s.status === "WIN" && s.takeProfit !== null) ? "Target tercapai" : "Profit diamankan")
    : s.exitReason === "channel" || s.exitReason === "trail" ? "Exit trailing" : s.exitReason === "time" ? "Waktu habis" : "Stop loss";
  return <span className={win ? "font-semibold text-[var(--ha-bull)]" : "text-[var(--ha-faint)]"}>{label}{days(s) ? <span className="block text-[11px] font-normal opacity-80">{days(s)}</span> : null}</span>;
}

function Pnl({ s, stake }: { s: FeedSignal; stake: Stake }) {
  if (!isClosed(s)) return <span className="text-[var(--ha-faint)]">—</span>;
  const usd = pnlUsd(s.resultR, stake);
  if (usd > 0) return <span className="inline-flex flex-col">
    <span className="text-[17px] font-bold tabular-nums text-[var(--ha-bull)] [text-shadow:0_0_14px_rgba(31,196,127,.45)]">{formatUsd(usd)}</span>
    {s.resultPct !== null && <span className="text-[11px] tabular-nums text-[var(--ha-bull)] opacity-80">+{s.resultPct.toFixed(2)}%</span>}
  </span>;
  return <span className="text-[13px] tabular-nums text-[var(--ha-bear)] opacity-70">{formatUsd(usd)}</span>;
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
    <button type="button" onClick={toggle} disabled={busy} aria-pressed={s.following}
      className={"inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[12px] font-semibold transition disabled:opacity-50 " +
        (s.following ? "border-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)] text-[var(--ha-cyan)]" : "border-[var(--ha-line-strong)] text-[var(--ha-ink)] hover:border-[var(--ha-cyan)]")}>
      {busy ? <Loader2 size={12} className="animate-spin"/> : s.following ? <Check size={12}/> : <UserPlus size={12}/>}
      {s.following ? "Diikuti" : "Ikuti"}
    </button>
    {count}
  </div>;
}

/** Phone layout: one card per signal, result first. */
function MobileSignal({ s, stake, now, follow }: { s: FeedSignal; stake: Stake; now: number; follow: React.ReactNode }) {
  const win = isClosed(s) && (s.resultR ?? 0) > 0, loss = isClosed(s) && !win;
  return <li className={"px-3 py-3.5 " + (win ? "bg-[linear-gradient(90deg,rgba(31,196,127,.14),transparent_75%)] shadow-[inset_3px_0_0_var(--ha-bull)]" : loss ? "opacity-75" : "")}>
    <div className="flex items-center gap-2.5">
      <CoinIcon symbol={s.symbol} size={32}/>
      <div className="min-w-0 flex-1">
        <Link href={`/terminal?symbol=${s.symbol}&tf=${termTf(s.timeframe)}`} className="flex items-center gap-2">
          <b className="text-[15px]">{base(s.symbol)}</b>
          <span className={"rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wider " + (s.side === "LONG" ? "bg-[var(--ha-bull-soft)] text-[var(--ha-bull)]" : "bg-[var(--ha-bear-soft)] text-[var(--ha-bear)]")}>{s.side}</span>
        </Link>
        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--ha-faint)]"><EngineTag engine={s.engine}/>{fmtTime(s.signalAt)}</div>
      </div>
      <div className="text-right"><Pnl s={s} stake={stake}/>{!isClosed(s) && <div className="text-[12px]"><Status s={s} now={now}/></div>}</div>
    </div>
    <dl className="mt-3 grid grid-cols-3 gap-2 text-[12px]">
      <div className="rounded-lg bg-[var(--ha-bg)] px-2.5 py-1.5"><dt className="text-[10px] uppercase tracking-wider text-[var(--ha-faint)]">Entry</dt><dd className="font-semibold tabular-nums">{formatPrice(s.entry)}</dd></div>
      <div className="rounded-lg bg-[var(--ha-bg)] px-2.5 py-1.5"><dt className="text-[10px] uppercase tracking-wider text-[var(--ha-faint)]">Target</dt>
        <dd className="font-semibold tabular-nums text-[var(--ha-bull)]">{s.takeProfit !== null ? formatPrice(s.takeProfit) : <span className="text-[var(--ha-cyan)]">Trailing</span>}</dd></div>
      <div className="rounded-lg bg-[var(--ha-bg)] px-2.5 py-1.5"><dt className="text-[10px] uppercase tracking-wider text-[var(--ha-faint)]">Stop</dt><dd className="font-semibold tabular-nums text-[var(--ha-bear)]">{formatPrice(s.stop)}</dd></div>
    </dl>
    <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-[var(--ha-faint)]">
      <span>{isClosed(s) ? <Status s={s} now={now}/> : <>Ukuran {sizeLabel(s, stake.riskPct)} · SL {stopDistancePct(s).toLocaleString("id-ID", { maximumFractionDigits: 2 })}%</>}</span>
      {follow}
    </div>
  </li>;
}

/** One card per signal category with its own live record, so nobody mixes them up. */
function Categories({ items, stake, onPick }: { items: FeedSignal[]; stake: Stake; onPick: (c: Cat) => void }) {
  return <section className="grid gap-2 md:grid-cols-3 md:gap-3">
    {LIVE_ENGINES.map(id => {
      const e = ENGINES[id], mine = items.filter(s => s.engine === id), st = feedStats(mine);
      const usd = mine.filter(isClosed).reduce((sum, s) => sum + pnlUsd(s.resultR, stake), 0);
      return <button key={id} type="button" onClick={() => onPick(id)} className="ha-panel px-4 py-3 text-left transition hover:border-[var(--ha-cyan)]">
        <div className="flex items-center gap-2"><EngineTag engine={id}/><b className="text-[14px]">{e.name}</b><span className="ml-auto text-[11px] text-[var(--ha-faint)]">{e.perDay}</span></div>
        <p className="mt-1.5 text-[12px] leading-5 text-[var(--ha-muted)]">{e.style}</p>
        <div className="mt-2 flex items-center gap-3 text-[12px] tabular-nums text-[var(--ha-faint)]">
          <span>{st.closed} selesai</span><span>{st.winRate === null ? "win rate —" : `win ${st.winRate}%`}</span><span>{st.active} berjalan</span>
          {st.closed > 0 && <span className={"ml-auto font-semibold " + (usd > 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-muted)]")}>{formatUsd(usd)}</span>}
        </div>
      </button>;
    })}
  </section>;
}

export default function SignalFeedTable() {
  const feed = useSignalFeed(30_000);
  const { stake, setStake } = useStake();
  const [filter, setFilter] = useState<Filter>("all");
  const [cat, setCat] = useState<Cat>("all");
  const [side, setSide] = useState<SideF>("all");
  const view = cat === "archive" ? "archive" : "active";
  const [archive, setArchive] = useState<{ items: FeedSignal[]; error: string } | null>(null);
  const [now, setNow] = useState(0);
  useEffect(() => { const tick = () => setNow(Date.now()); const t0 = window.setTimeout(tick, 0); const t = window.setInterval(tick, 30_000); return () => { window.clearTimeout(t0); window.clearInterval(t); }; }, []);
  useEffect(() => {
    if (view !== "archive" || archive) return;
    let alive = true;
    fetchEngineFeed("alpha-v1")
      .then(r => { if (alive) setArchive({ items: r.items, error: "" }); })
      .catch(e => { if (alive) setArchive({ items: [], error: e instanceof Error ? e.message : "Arsip tidak tersedia" }); });
    return () => { alive = false; };
  }, [view, archive]);
  const items = useMemo(() => cat === "archive" ? archive?.items ?? []
    : cat === "all" ? feed.items : feed.items.filter(s => s.engine === cat), [cat, feed.items, archive]);
  const rows = items.filter(s => side === "all" || s.side === side).filter(s => filter === "all" ? true
    : filter === "active" ? s.status === "PENDING" || s.status === "OPEN"
    : isClosed(s));
  const loading = view === "active" ? feed.loading : !archive;
  const error = view === "active" ? feed.error : archive?.error ?? "";

  return <main className="min-w-0">
    <header className="sticky top-14 z-30 flex items-center gap-3 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] px-4 py-3 backdrop-blur-xl lg:top-0 lg:px-6">
      <div>
        <h1 className="text-[18px] font-semibold tracking-tight">Sinyal</h1>
        <p className="text-[11px] text-[var(--ha-faint)]">Intraday, swing & trend · dipantau otomatis 24 jam sampai posisi tutup</p>
      </div>
      <div className="ml-auto flex items-center gap-2">
        <button type="button" onClick={feed.reload} title="Muat ulang" className="rounded-lg border border-[var(--ha-line)] p-2 text-[var(--ha-muted)] hover:text-[var(--ha-ink)]"><RefreshCw size={15}/></button>
        <span className="hidden lg:block"><SignalBell/></span>
      </div>
    </header>

    <nav aria-label="Kategori sinyal" className="ha-no-scrollbar flex gap-1 overflow-x-auto border-b border-[var(--ha-line)] px-3 md:px-4 lg:px-6">
      {(["all", ...LIVE_ENGINES, "archive"] as Cat[]).map(c => <button key={c} type="button" onClick={() => setCat(c)} aria-current={cat === c ? "page" : undefined}
        className={"shrink-0 border-b-2 px-3 py-2.5 text-[13px] font-semibold transition " + (cat === c ? "border-[var(--ha-cyan)] text-[var(--ha-ink)]" : "border-transparent text-[var(--ha-faint)] hover:text-[var(--ha-muted)]")}>
        {c === "all" ? "Semua" : c === "archive" ? "Arsip" : ENGINES[c].name}
        {c !== "all" && c !== "archive" && <span className="ml-1.5 text-[11px] font-normal tabular-nums text-[var(--ha-faint)]">{feed.items.filter(s => s.engine === c && (s.status === "PENDING" || s.status === "OPEN")).length || ""}</span>}
      </button>)}
    </nav>

    <div className="mx-auto max-w-[1400px] space-y-4 px-3 py-4 md:px-4 md:py-5 lg:px-6">
      {view === "archive" && <p className="flex items-start gap-2 rounded-xl border border-[var(--ha-line-strong)] bg-[var(--ha-panel-2)] px-4 py-3 text-[13px] leading-6 text-[var(--ha-muted)]">
        <Archive size={15} className="mt-1 shrink-0 text-[var(--ha-faint)]"/>
        <span><b className="text-[var(--ha-ink)]">Arsip Alpha v1 (sinyal 1 jam).</b> Dihentikan 3 Des 2026 dan diganti engine Trend Harian. Semua datanya tetap disimpan.</span>
      </p>}
      <Hero items={items} stake={stake} setStake={setStake} now={now} archive={view === "archive"}/>
      <WinStrip items={items} stake={stake}/>
      {cat === "all" && <Categories items={feed.items} stake={stake} onPick={setCat}/>}

      <section className="ha-panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--ha-line)] px-4 py-3">
          <div className="ha-seg">{(["all", "active", "closed"] as Filter[]).map(f => <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>{FILTER_LABEL[f]}</button>)}</div>
          <div className="ha-seg">{(["all", "LONG", "SHORT"] as SideF[]).map(f => <button key={f} type="button" aria-pressed={side === f} onClick={() => setSide(f)}>{f === "all" ? "Long & Short" : f === "LONG" ? "Long" : "Short"}</button>)}</div>
          <span className="ml-auto text-[12px] tabular-nums text-[var(--ha-faint)]">{rows.length} sinyal</span>
        </div>
        {filter === "closed" && <ResultsPanel items={items} stake={stake}/>}
        {error && <p className="px-4 py-10 text-center text-[13px] text-[var(--ha-muted)]">{error}</p>}
        {!error && !rows.length && <div className="px-4 py-12 text-center">
          <p className="text-[14px] font-medium">{loading ? "Memuat sinyal…" : view === "active" ? "Belum ada sinyal di sini." : "Tidak ada sinyal di tampilan ini."}</p>
          {!loading && view === "active" && <p className="mx-auto mt-1 max-w-md text-[12px] leading-5 text-[var(--ha-faint)]">Engine memeriksa pasar setiap 15 menit (intraday), setiap 4 jam (swing) dan setiap pagi 08:05 WIB (trend). Begitu ada sinyal, kamu langsung dapat notifikasi di sini.</p>}
        </div>}
        {rows.length > 0 && <ul className="divide-y divide-[var(--ha-line)] md:hidden">
          {rows.map(s => <MobileSignal key={s.id} s={s} stake={stake} now={now} follow={view === "active" ? <Follow s={s} onChange={() => void feed.reload()}/> : null}/>)}
        </ul>}
        {rows.length > 0 && <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[1080px] text-left text-[13px]">
            <thead className="text-[11px] uppercase tracking-[.12em] text-[var(--ha-faint)]">
              <tr className="border-b border-[var(--ha-line)]">
                {["Waktu (WIB)", "Kategori", "Pair", "Posisi", "Entry", "Target", "Stop loss", `Ukuran · risiko ${stake.riskPct.toLocaleString("id-ID")}%`, "Status", "Hasil", ""].map((h, i) => <th key={i} className="px-4 py-3 font-semibold">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map(s => {
                const win = isClosed(s) && (s.resultR ?? 0) > 0, loss = isClosed(s) && !win;
                return <tr key={s.id} className={"border-b border-[var(--ha-line)] last:border-b-0 transition " +
                  (win ? "bg-[linear-gradient(90deg,rgba(31,196,127,.13),transparent_70%)] shadow-[inset_3px_0_0_var(--ha-bull)]" : loss ? "text-[var(--ha-muted)]" : "hover:bg-[var(--ha-panel-2)]")}>
                  <td className="px-4 py-3.5 text-[12px] text-[var(--ha-muted)] tabular-nums">{fmtTime(s.signalAt)}</td>
                  <td className="px-4 py-3.5"><EngineTag engine={s.engine}/></td>
                  <td className="px-4 py-3.5"><Link href={`/terminal?symbol=${s.symbol}&tf=${termTf(s.timeframe)}`} className="flex items-center gap-2 hover:text-[var(--ha-cyan)]">
                    <CoinIcon symbol={s.symbol} size={22}/><b className={loss ? "font-semibold" : ""}>{base(s.symbol)}/USDT</b></Link></td>
                  <td className={"px-4 py-3.5 font-bold tracking-wider " + (loss ? "opacity-70 " : "") + (s.side === "LONG" ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{s.side}</td>
                  <td className="px-4 py-3.5 tabular-nums">{formatPrice(s.entry)}</td>
                  <td className="px-4 py-3.5 tabular-nums">{s.takeProfit !== null
                    ? <span className="text-[var(--ha-bull)]">{formatPrice(s.takeProfit)}</span>
                    : <span className="inline-flex flex-col"><span className="font-medium text-[var(--ha-cyan)]">Trailing</span><span className="text-[11px] text-[var(--ha-faint)]">ikut tren</span></span>}</td>
                  <td className={"px-4 py-3.5 tabular-nums " + (loss ? "" : "text-[var(--ha-bear)]")}>{formatPrice(s.stop)}</td>
                  <td className="px-4 py-3.5 tabular-nums"><SizeCell s={s} risk={stake.riskPct}/></td>
                  <td className="px-4 py-3.5"><Status s={s} now={now}/></td>
                  <td className="px-4 py-3.5"><Pnl s={s} stake={stake}/></td>
                  <td className="px-4 py-3.5">{view === "active" ? <Follow s={s} onChange={() => void feed.reload()}/> : null}</td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>}
      </section>
      <p className="text-[11px] leading-5 text-[var(--ha-faint)]">
        Kategori diuji terpisah: Trend Harian punya uji historis terpanjang, Swing 4 Jam dan Intraday baru dipublikasikan, hasil masing-masing tercatat apa adanya. Hasil dalam dolar adalah simulasi untuk modal {compactCapital(stake.capital)} dengan risiko {stake.riskPct.toLocaleString("id-ID")}% per sinyal, sebelum biaya exchange. Hasil sebelumnya tidak menjamin hasil berikutnya. Bukan saran keuangan.
      </p>
    </div>
  </main>;
}
