"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, ArrowDownRight, ArrowUpRight, Calculator, Flame, Gauge, Loader2, Maximize2, MessageCircle, Minimize2, Minus, RefreshCw, Search, Star, TrendingDown, TrendingUp, Waves, Zap } from "lucide-react";
import { getInstrument, timeframes, type Market, type SymbolKey } from "./instruments";
import TradingViewChart from "./tradingview-chart";
import CoinIcon from "./coin-icon";
import SignalBell from "./signal-bell";
import type { VerifiedAlpha } from "./alpha-decision-brief";
import { useUniverse } from "./use-universe";
import { createBybitTickerSocket } from "@/lib/market-data/bybit-live";
import { TERMINAL_PREFS_KEY, parseTerminalPrefs, decodeTerminalLink } from "@/lib/trading/v2/terminal-preferences";
import { decodeScannerChartLink } from "@/lib/trading/v2/market-scanner-model";
import { compactUsd, formatPrice, funding8h, EXTREME_FUNDING_8H, type RadarRow } from "@/lib/trading/v2/market-pulse";

/** Forex & metals tab. Gold and silver trade as USDT perpetuals (live volume); currency pairs use free public candles. */
const FX_TAB: { id: SymbolKey; name: string }[] = [
  { id: "XAUUSDT", name: "Emas (XAU/USD)" }, { id: "XAGUSDT", name: "Perak (XAG/USD)" },
  { id: "EURUSD", name: "Euro / Dolar AS" }, { id: "GBPUSD", name: "Pound / Dolar AS" }, { id: "USDJPY", name: "Dolar AS / Yen" },
  { id: "AUDUSD", name: "Dolar Australia / Dolar AS" }, { id: "USDCAD", name: "Dolar AS / Dolar Kanada" }, { id: "USDCHF", name: "Dolar AS / Franc Swiss" },
  { id: "NZDUSD", name: "Dolar NZ / Dolar AS" }, { id: "EURJPY", name: "Euro / Yen" }, { id: "GBPJPY", name: "Pound / Yen" },
];
const ALIAS: Record<string, string> = { XAUUSD: "XAUUSDT" };
type FxQuote = { symbol: string; price: number; change24h: number | null; high24h: number | null; low24h: number | null };

/** Forex prices from the server (refreshes every 15 s while the forex tab is open). */
function useFxQuotes(enabled: boolean) {
  const [quotes, setQuotes] = useState<Record<string, FxQuote>>({});
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const get = () => fetch("/api/v2/forex/quote", { cache: "no-store" }).then(r => r.json())
      .then(j => { if (alive && j.success) setQuotes(Object.fromEntries((j.quotes as FxQuote[]).map(q => [q.symbol, q]))); }).catch(() => null);
    void get();
    const t = window.setInterval(() => { if (document.visibilityState === "visible") void get(); }, 15_000);
    return () => { alive = false; window.clearInterval(t); };
  }, [enabled]);
  return quotes;
}
const MTF = ["15m", "1h", "4h", "1d"] as const;
const FAV_KEY = "hiddenalpha:favorites";
const BIAS_UI = {
  BULLISH: { label: "Bullish", tone: "text-[var(--ha-bull)]", soft: "bg-[var(--ha-bull-soft)] border-[rgba(31,196,127,.35)]", icon: ArrowUpRight },
  BEARISH: { label: "Bearish", tone: "text-[var(--ha-bear)]", soft: "bg-[var(--ha-bear-soft)] border-[rgba(240,80,92,.35)]", icon: ArrowDownRight },
  NEUTRAL: { label: "Netral", tone: "text-[var(--ha-muted)]", soft: "bg-[var(--ha-raised)] border-[var(--ha-line-strong)]", icon: Minus },
} as const;
const WORD: Record<string, string> = {
  BULLISH: "naik", BEARISH: "turun", NEUTRAL: "datar", UP: "naik", DOWN: "turun", SIDEWAYS: "datar", STRONG: "kuat", WEAK: "lemah",
  HIGH: "tinggi", LOW: "rendah", NORMAL: "normal", ELEVATED: "ramai", EXTREME: "ekstrem", MODERATE: "sedang",
};
/** Plain-Indonesian wording for the engine's reasons. */
const REASON: [RegExp, string | ((m: RegExpMatchArray) => string)][] = [
  [/^Price is above EMA20$/, "Harga di atas rata-rata 20 candle (EMA20)"],
  [/^Price is below EMA20$/, "Harga di bawah rata-rata 20 candle (EMA20)"],
  [/^EMA20 is above EMA50$/, "EMA20 di atas EMA50: tren jangka pendek menguat"],
  [/^EMA20 is below EMA50$/, "EMA20 di bawah EMA50: tren jangka pendek melemah"],
  [/^RSI supports bullish momentum$/, "RSI mendukung momentum naik"],
  [/^RSI supports bearish momentum$/, "RSI mendukung momentum turun"],
  [/^RSI is strongly bullish but overbought$/, "RSI sangat kuat tapi sudah jenuh beli"],
  [/^RSI is strongly bearish but oversold$/, "RSI sangat lemah tapi sudah jenuh jual"],
  [/^RSI is in a neutral momentum zone$/, "RSI di zona netral"],
  [/^Market structure is bullish$/, "Struktur pasar naik (higher high / higher low)"],
  [/^Market structure is bearish$/, "Struktur pasar turun (lower high / lower low)"],
  [/^Market structure is ranging$/, "Struktur pasar sideways"],
  [/^Latest structure swing is (\w+)$/, m => `Swing terakhir: ${m[1]}`],
  [/^(\w+) (bullish|bearish) structure break$/, m => `${m[1]} ${m[2] === "bullish" ? "naik" : "turun"}: struktur ditembus`],
  [/^Volume is weak at ([\d.]+)x average$/, m => `Volume lemah, ${m[1]}× rata-rata`],
  [/^Volume strongly confirms the move at ([\d.]+)x average$/, m => `Volume kuat mengonfirmasi, ${m[1]}× rata-rata`],
  [/^Volume is at ([\d.]+)x average$/, m => `Volume ${m[1]}× rata-rata`],
  [/^High volatility increases trade risk$/, "Volatilitas tinggi, risiko trade lebih besar"],
  [/^Market volatility is relatively low$/, "Volatilitas relatif rendah"],
  [/^Market volatility is relatively high$/, "Volatilitas relatif tinggi"],
  [/^Market volatility is within a normal range$/, "Volatilitas normal"],
];
function reasonId(r: string) {
  for (const [re, out] of REASON) { const m = r.match(re); if (m) return typeof out === "string" ? out : out(m); }
  return r;
}

/** Forex quotes use pip precision (5 decimals, 3 for yen pairs). */
const fxPrice = (v: number) => v.toFixed(v >= 20 ? 3 : 5);
const word = (v: string) => WORD[v.toUpperCase()] ?? v.toLowerCase().replace(/_/g, " ");

function readAlpha(input: unknown): VerifiedAlpha | null {
  if (!input || typeof input !== "object") return null;
  const v = input as Record<string, unknown>;
  const m = v.market as Record<string, unknown> | undefined, k = v.keyLevels as Record<string, unknown> | undefined;
  if (typeof v.symbol !== "string" || typeof v.timeframe !== "string" || !m || !k || !v.trend || !v.momentum || !v.volume || !v.volatility) return null;
  if (!["BULLISH", "BEARISH", "NEUTRAL"].includes(String(m.bias)) || typeof m.score !== "number" || typeof m.confidence !== "number") return null;
  if (!Array.isArray(v.reasons)) return null;
  return v as unknown as VerifiedAlpha;
}

type Analysis = { data: VerifiedAlpha | null; error: string; loading: boolean };
/** Rule-based read of one symbol on several timeframes (server caches per closed candle). */
function useAnalysis(symbol: SymbolKey, frames: readonly string[], forex: boolean, nonce: number) {
  const [state, setState] = useState<Record<string, Analysis>>({});
  useEffect(() => {
    const ctrl = new AbortController();
    const t = window.setTimeout(() => setState(Object.fromEntries(frames.map(f => [f, { data: null, error: "", loading: true }]))), 0);
    for (const tf of frames) {
      const url = (forex ? "/api/v2/forex/analysis?" : "/api/v2/analysis?") + new URLSearchParams({ symbol, timeframe: tf });
      fetch(url, { cache: "no-store", signal: ctrl.signal }).then(r => r.json().then(j => ({ ok: r.ok, j })))
        .then(({ ok, j }) => {
          const data = ok && j?.success ? readAlpha(j.alpha) : null;
          setState(s => ({ ...s, [tf]: { data, loading: false, error: data ? "" : typeof j?.error === "string" ? j.error : "Analisis belum tersedia" } }));
        })
        .catch(e => { if (!ctrl.signal.aborted) setState(s => ({ ...s, [tf]: { data: null, loading: false, error: String(e) } })); });
    }
    return () => { ctrl.abort(); window.clearTimeout(t); };
  }, [symbol, frames, forex, nonce]);
  return state;
}

/** Live last price over the websocket, falling back to the 20s universe snapshot. */
function useLivePrice(symbol: SymbolKey, enabled: boolean) {
  const [live, setLive] = useState<{ symbol: string; price: number; change: number | null } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let conn: ReturnType<typeof createBybitTickerSocket> | undefined;
    try {
      conn = createBybitTickerSocket([symbol], t => {
        if (t.symbol === symbol && t.lastPrice > 0) setLive(prev => ({ symbol, price: t.lastPrice,
          change: t.has24hChange === false ? (prev?.symbol === symbol ? prev.change : null) : t.price24hChange }));
      });
    } catch { /* socket unavailable: snapshot only */ }
    return () => { try { (conn as unknown as { close?: () => void })?.close?.(); } catch { /* ignore */ } };
  }, [symbol, enabled]);
  return live?.symbol === symbol ? live : null;
}

function useFavorites() {
  const [fav, setFav] = useState<string[]>([]);
  useEffect(() => {
    const read = () => { try { const v = JSON.parse(window.localStorage.getItem(FAV_KEY) ?? "[]"); if (Array.isArray(v)) setFav(v.filter(x => typeof x === "string").slice(0, 30)); } catch { /* ignore */ } };
    const t = window.setTimeout(read, 0);
    window.addEventListener("storage", read);
    return () => { window.clearTimeout(t); window.removeEventListener("storage", read); };
  }, []);
  const toggle = (s: string) => setFav(prev => {
    const next = prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s];
    try { window.localStorage.setItem(FAV_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });
  return { fav, toggle };
}

/** Half-circle gauge for the -100..100 context score. */
function ScoreGauge({ score, bias }: { score: number; bias: keyof typeof BIAS_UI }) {
  const v = Math.max(-100, Math.min(100, score)), a = Math.PI * (1 - (v + 100) / 200);
  const x = 60 + 46 * Math.cos(a), y = 60 - 46 * Math.sin(a);
  const color = bias === "BULLISH" ? "var(--ha-bull)" : bias === "BEARISH" ? "var(--ha-bear)" : "var(--ha-muted)";
  return <svg viewBox="0 0 120 70" className="h-[70px] w-[120px] shrink-0" role="img" aria-label={`Skor ${v}`}>
    <defs><linearGradient id="gauge" x1="0" x2="1"><stop offset="0" stopColor="var(--ha-bear)"/><stop offset=".5" stopColor="var(--ha-line-strong)"/><stop offset="1" stopColor="var(--ha-bull)"/></linearGradient></defs>
    <path d="M14 60 A46 46 0 0 1 106 60" fill="none" stroke="url(#gauge)" strokeWidth="8" strokeLinecap="round" opacity=".9"/>
    <line x1="60" y1="60" x2={x} y2={y} stroke={color} strokeWidth="3" strokeLinecap="round"/>
    <circle cx="60" cy="60" r="5" fill={color}/>
  </svg>;
}

function Meter({ label, value, pct, icon: Icon }: { label: string; value: string; pct: number; icon: typeof Activity }) {
  return <div className="rounded-xl border border-[var(--ha-line)] bg-[var(--ha-bg)] px-3 py-2.5">
    <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[.12em] text-[var(--ha-faint)]"><Icon size={11}/>{label}</div>
    <div className="mt-1 text-[13px] font-semibold capitalize">{value}</div>
    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-[var(--ha-raised)]"><div className="h-full rounded-full bg-[var(--ha-cyan)]" style={{ width: `${Math.max(4, Math.min(100, pct))}%` }}/></div>
  </div>;
}

function LevelLadder({ alpha, price, fmt }: { alpha: VerifiedAlpha; price: number; fmt: (v: number) => string }) {
  const k = alpha.keyLevels;
  const all: [string, number | null, "bear" | "bull" | "now"][] = [["R2", k.r2, "bear"], ["R1", k.r1, "bear"], ["Harga", price, "now"], ["S1", k.s1, "bull"], ["S2", k.s2, "bull"]];
  const rows = all.filter((r): r is [string, number, "bear" | "bull" | "now"] => r[1] !== null && Number.isFinite(r[1]));
  return <div className="space-y-1">
    {rows.map(([name, v, kind]) => {
      const dist = kind === "now" ? null : ((v - price) / price) * 100;
      return <div key={name} className={"flex items-center gap-2 rounded-lg px-3 py-1.5 text-[12px] " + (kind === "now" ? "border border-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)]" : "bg-[var(--ha-bg)]")}>
        <span className={"w-12 font-semibold " + (kind === "bear" ? "text-[var(--ha-bear)]" : kind === "bull" ? "text-[var(--ha-bull)]" : "text-[var(--ha-cyan)]")}>{name}</span>
        <span className="flex-1 font-semibold tabular-nums">{fmt(v)}</span>
        {dist !== null && <span className="tabular-nums text-[var(--ha-faint)]">{dist > 0 ? "+" : ""}{dist.toFixed(2)}%</span>}
      </div>;
    })}
  </div>;
}

/** Opens the risk calculator prefilled: entry at the price, stop at the nearest level on the other side. */
function riskHref(a: VerifiedAlpha | null, price: number | null) {
  if (!a || price === null) return "/risk";
  const short = a.market.bias === "BEARISH", k = a.keyLevels;
  const stop = short ? k.r1 ?? k.r2 : k.s1 ?? k.s2;
  const q = new URLSearchParams({ entry: String(price), side: short ? "SHORT" : "LONG" });
  if (stop) q.set("stop", String(stop));
  return `/risk?${q}`;
}

function InsightRail({ symbol, timeframe, analysis, price, forex, onRetry }: { symbol: SymbolKey; timeframe: string; analysis: Record<string, Analysis>; price: number | null; forex: boolean; onRetry: () => void }) {
  const cur = analysis[timeframe];
  const a = cur?.data ?? null;
  const ui = a ? BIAS_UI[a.market.bias] : null;
  const BiasIcon = ui?.icon ?? Minus;
  const agree = MTF.filter(f => analysis[f]?.data?.market.bias === a?.market.bias).length;
  return <aside className="grid content-start gap-3">
    <section className="ha-panel overflow-hidden">
      <div className="flex items-center gap-2 border-b border-[var(--ha-line)] px-4 py-3">
        <Zap size={15} className="text-[var(--ha-cyan)]"/><h2 className="text-[13px] font-semibold">Pembacaan teknikal · {timeframe.toUpperCase()}</h2>
        <button type="button" onClick={onRetry} className="ml-auto rounded-md p-1 text-[var(--ha-faint)] hover:text-[var(--ha-ink)]" aria-label="Muat ulang analisis"><RefreshCw size={13}/></button>
      </div>
      <div className="p-4">
        {cur?.loading ? <div className="flex items-center gap-3"><Loader2 size={18} className="animate-spin text-[var(--ha-cyan)]"/><span className="text-[13px] text-[var(--ha-muted)]">Membaca chart {symbol.replace(/USDT$/, "")}…</span></div>
          : !a || !ui ? <div className="text-[13px] leading-6 text-[var(--ha-muted)]">{cur?.error && /tutup/i.test(cur.error)
              ? <>{cur.error} Pembacaan muncul lagi saat pasar buka. Chart tetap bisa dipakai.</>
              : <>Analisis belum tersedia untuk {forex ? "pair" : "pasar"} ini di timeframe {timeframe.toUpperCase()}. Coba timeframe lain, atau tanya langsung di <Link href="/analyst" className="text-[var(--ha-cyan)] hover:underline">Private Analyst</Link>.</>}</div>
          : <>
            <div className="flex items-center gap-3">
              <ScoreGauge score={a.market.score} bias={a.market.bias}/>
              <div className="min-w-0">
                <div className={"flex items-center gap-1.5 text-[26px] font-bold leading-none " + ui.tone}><BiasIcon size={24}/>{ui.label}</div>
                <div className="mt-1 text-[12px] text-[var(--ha-muted)]">Skor {a.market.score > 0 ? "+" : ""}{a.market.score.toFixed(0)} · keyakinan {Math.round(a.market.confidence)}%</div>
                <div className="mt-0.5 text-[11px] text-[var(--ha-faint)]">{agree}/{MTF.length} timeframe searah</div>
              </div>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Meter label="Tren" value={word(a.trend.direction)} pct={a.trend.strength} icon={a.market.bias === "BEARISH" ? TrendingDown : TrendingUp}/>
              <Meter label="Momentum" value={word(a.momentum.direction)} pct={a.momentum.strength} icon={Activity}/>
              <Meter label={forex ? "Aktivitas" : "Volume"} value={word(a.volume.condition)} pct={Math.min(100, a.volume.ratio * 50)} icon={Waves}/>
              <Meter label="Volatilitas" value={word(a.volatility.level)} pct={Math.min(100, (a.volatility.percentage ?? 1) * 25)} icon={Gauge}/>
            </div>
          </>}
      </div>
    </section>

    <section className="ha-panel p-4">
      <div className="mb-2 text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">Semua timeframe</div>
      <div className="grid grid-cols-4 gap-2">
        {MTF.map(f => {
          const d = analysis[f]?.data, b = d ? BIAS_UI[d.market.bias] : null;
          return <div key={f} className={"rounded-xl border px-2 py-2 text-center " + (b ? b.soft : "border-[var(--ha-line)] bg-[var(--ha-bg)]")}>
            <div className="text-[10px] font-semibold text-[var(--ha-faint)]">{f.toUpperCase()}</div>
            <div className={"mt-0.5 text-[12px] font-bold " + (b ? b.tone : "text-[var(--ha-faint)]")}>{analysis[f]?.loading ? "…" : b ? b.label : "—"}</div>
          </div>;
        })}
      </div>
    </section>

    {a && price !== null && <section className="ha-panel p-4">
      <div className="mb-2 text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">Level penting</div>
      <LevelLadder alpha={a} price={price} fmt={forex ? fxPrice : formatPrice}/>
    </section>}

    {a && a.reasons.length > 0 && <section className="ha-panel p-4">
      <div className="mb-2 text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">Kenapa begitu</div>
      <ul className="space-y-1.5 text-[12px] leading-5 text-[var(--ha-muted)]">{a.reasons.slice(0, 5).map(r => <li key={r} className="flex gap-2"><span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[var(--ha-cyan)]"/>{reasonId(r)}</li>)}</ul>
    </section>}

    <div className="grid grid-cols-2 gap-2">
      <Link href={riskHref(a, price)} className="ha-btn-ghost"><Calculator size={14}/>Ukuran posisi</Link>
      <Link href="/analyst" className="ha-btn-primary"><MessageCircle size={14}/>Tanya analyst</Link>
    </div>
    <p className="px-1 text-[11px] leading-5 text-[var(--ha-faint)]">Pembacaan otomatis dari candle yang sudah tutup. Untuk edukasi, bukan saran keuangan.</p>
  </aside>;
}

function MarketTable({ rows, onPick, selected }: { rows: RadarRow[]; onPick: (s: string) => void; selected: string }) {
  const [tab, setTab] = useState<"volume" | "up" | "down">("volume");
  const list = useMemo(() => {
    const liquid = rows.filter(r => r.turnover24h >= 5_000_000);
    if (tab === "up") return [...liquid].sort((a, b) => b.change24h - a.change24h).slice(0, 10);
    if (tab === "down") return [...liquid].sort((a, b) => a.change24h - b.change24h).slice(0, 10);
    return rows.slice(0, 10);
  }, [rows, tab]);
  return <section className="ha-panel overflow-hidden">
    <div className="flex items-center gap-2 border-b border-[var(--ha-line)] px-4 py-2.5">
      <Flame size={15} className="text-[var(--ha-warn)]"/><h2 className="text-[13px] font-semibold">Pasar hari ini</h2>
      <div className="ha-seg ml-auto">{([["volume", "Teramai"], ["up", "Naik"], ["down", "Turun"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
    </div>
    <div className="grid sm:grid-cols-2">
      {list.map(r => <button key={r.symbol} type="button" onClick={() => onPick(r.symbol)}
        className={"flex items-center gap-2.5 border-b border-[var(--ha-line)] px-4 py-2.5 text-left text-[13px] transition sm:odd:border-r " + (r.symbol === selected ? "bg-[var(--ha-cyan-soft)]" : "hover:bg-[var(--ha-raised)]")}>
        <CoinIcon symbol={r.symbol} size={22}/><span className="font-semibold">{r.base}</span>
        <span className="ml-auto tabular-nums text-[var(--ha-muted)]">{formatPrice(r.price)}</span>
        <span className={"w-16 text-right font-semibold tabular-nums " + (r.change24h >= 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{r.change24h >= 0 ? "+" : ""}{r.change24h.toFixed(2)}%</span>
      </button>)}
    </div>
  </section>;
}

export default function TradingTerminal() {
  const [symbol, setSymbol] = useState<SymbolKey>("BTCUSDT");
  const [timeframe, setTimeframe] = useState("1h");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [focus, setFocus] = useState(false);
  const [ready, setReady] = useState(false);
  const [nonce, setNonce] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const universe = useUniverse(true, 20_000);
  const { fav, toggle } = useFavorites();
  const market: Market = getInstrument(symbol).market;
  const forex = market === "forex";
  const fxTab = forex || FX_TAB.some(f => f.id === symbol);
  const fxQuotes = useFxQuotes(fxTab);
  const fxq = forex ? fxQuotes[symbol] ?? null : null;
  const row = universe.rows.find(r => r.symbol === symbol) ?? null;
  const live = useLivePrice(symbol, !forex);
  const price = live?.price ?? row?.price ?? fxq?.price ?? null;
  const change = live?.change ?? row?.change24h ?? fxq?.change24h ?? null;
  const frames = useMemo(() => Array.from(new Set([timeframe, ...MTF])), [timeframe]);
  const analysis = useAnalysis(symbol, frames, forex, nonce);
  const f8 = row ? funding8h(row) : null;

  useEffect(() => {
    const t = window.setTimeout(() => {
      let saved = null;
      try { saved = parseTerminalPrefs(window.localStorage.getItem(TERMINAL_PREFS_KEY)); } catch { /* ignore */ }
      const next = decodeTerminalLink(window.location.search) ?? decodeScannerChartLink(window.location.search) ?? saved;
      if (next) { setSymbol(ALIAS[next.symbol] ?? next.symbol); setTimeframe(next.timeframe); }
      setReady(true);
    }, 0);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    if (!ready) return;
    try { window.localStorage.setItem(TERMINAL_PREFS_KEY, JSON.stringify({ symbol, timeframe })); } catch { /* ignore */ }
    const url = new URL(window.location.href);
    url.searchParams.set("symbol", symbol); url.searchParams.set("tf", timeframe);
    window.history.replaceState(null, "", url.toString());
  }, [ready, symbol, timeframe]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      const el = e.target instanceof HTMLElement ? e.target : null;
      const typing = el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
      if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") || (e.key === "/" && !typing)) { e.preventDefault(); searchRef.current?.focus(); setSearchOpen(true); }
      else if (e.key.toLowerCase() === "f" && !typing && !e.metaKey && !e.ctrlKey) setFocus(v => !v);
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const q = query.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  type Match = { id: string; row: RadarRow | null; name?: string };
  const matches = useMemo((): Match[] => {
    if (!q) return [];
    const fx = FX_TAB.filter(f => !f.id.endsWith("USDT") && (f.id.includes(q) || f.name.toUpperCase().includes(q))).map((f): Match => ({ id: f.id, row: null, name: f.name }));
    const c = universe.rows.filter(r => r.base.startsWith(q)).concat(universe.rows.filter(r => !r.base.startsWith(q) && r.base.includes(q))).slice(0, 10).map((r): Match => ({ id: r.symbol, row: r }));
    return [...c, ...fx].slice(0, 10);
  }, [q, universe.rows]);
  const pick = useCallback((id: string) => { setSymbol(id); setQuery(""); setSearchOpen(false); setHi(0); }, []);
  const chips = (fav.length ? fav : ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "DOGEUSDT"]).slice(0, 12);
  const starred = fav.includes(symbol);
  const base = symbol.endsWith("USDT") ? symbol.slice(0, -4) : symbol;

  return <main className="min-w-0">
    <header className="sticky top-0 z-40 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.88)] backdrop-blur-xl">
      <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 lg:px-5">
        <div className="relative min-w-0 flex-1 max-[360px]:basis-full sm:max-w-[360px]">
          <div className="flex items-center gap-2 rounded-xl border border-[var(--ha-line)] bg-[var(--ha-surface)] px-3 py-2 focus-within:border-[var(--ha-cyan)]">
            <Search size={15} className="shrink-0 text-[var(--ha-faint)]"/>
            <input ref={searchRef} value={query} onFocus={() => setSearchOpen(true)} onBlur={() => window.setTimeout(() => setSearchOpen(false), 120)}
              onChange={e => { setQuery(e.target.value); setHi(0); setSearchOpen(true); }}
              onKeyDown={e => {
                if (e.key === "ArrowDown") { e.preventDefault(); setHi(i => Math.min(i + 1, matches.length - 1)); }
                else if (e.key === "ArrowUp") { e.preventDefault(); setHi(i => Math.max(0, i - 1)); }
                else if (e.key === "Enter" && matches.length) { e.preventDefault(); pick(matches[hi]?.id ?? matches[0].id); }
                else if (e.key === "Escape") { setQuery(""); searchRef.current?.blur(); }
              }}
              placeholder="Cari koin atau pair…" aria-label="Cari pasar"
              className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-[var(--ha-faint)]"/>
            <kbd className="hidden rounded border border-[var(--ha-line-strong)] px-1.5 text-[10px] text-[var(--ha-faint)] sm:inline">⌘K</kbd>
          </div>
          {searchOpen && q && <div role="listbox" className="absolute left-0 top-full z-50 mt-1.5 max-h-80 w-full min-w-[300px] overflow-y-auto rounded-xl border border-[var(--ha-line-strong)] bg-[var(--ha-panel-2)] p-1 shadow-[0_24px_60px_-20px_rgba(0,0,0,.85)]">
            {matches.length ? matches.map((m, i) => <button key={m.id} type="button" role="option" aria-selected={i === hi} onMouseDown={e => e.preventDefault()} onClick={() => pick(m.id)}
              className={"flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] " + (i === hi ? "bg-[var(--ha-cyan-soft)]" : "hover:bg-[var(--ha-raised)]")}>
              <CoinIcon symbol={m.id} size={22}/><span className="flex-1 font-semibold">{m.id.replace(/USDT$/, "")}<span className="ml-1 font-normal text-[var(--ha-faint)]">{m.row ? "/USDT" : m.name}</span></span>
              {m.row && <span className="text-right tabular-nums"><span className="block">{formatPrice(m.row.price)}</span>
                <span className={"block text-[11px] " + (m.row.change24h >= 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{m.row.change24h >= 0 ? "+" : ""}{m.row.change24h.toFixed(2)}%</span></span>}
            </button>) : <p className="px-3 py-3 text-[12px] text-[var(--ha-muted)]">Tidak ada pasar yang cocok</p>}
          </div>}
        </div>
        <div className="ha-seg shrink-0">
          <button type="button" aria-pressed={!fxTab} onClick={() => { if (fxTab) pick("BTCUSDT"); }}>Crypto</button>
          <button type="button" aria-pressed={fxTab} onClick={() => { if (!fxTab) pick("XAUUSDT"); }}>Forex & Emas</button>
        </div>
        <div className="ml-auto shrink-0"><SignalBell/></div>
      </div>
      <div className="ha-no-scrollbar flex gap-1.5 overflow-x-auto border-t border-[var(--ha-line)] px-3 py-2 lg:px-5">
        {(fxTab ? FX_TAB.map(f => f.id) : chips).map(id => {
          const u = universe.rows.find(x => x.symbol === id), fq = fxQuotes[id];
          const r = u ?? (fq && fq.change24h !== null ? { change24h: fq.change24h } : null);
          return <button key={id} type="button" onClick={() => pick(id)} aria-pressed={id === symbol}
            className={"flex shrink-0 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[12px] transition " + (id === symbol ? "border-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)]" : "border-[var(--ha-line)] hover:border-[var(--ha-line-strong)]")}>
            <CoinIcon symbol={id} size={16}/><span className="font-semibold">{id === "XAUUSDT" ? "Emas" : id === "XAGUSDT" ? "Perak" : id.replace(/USDT$/, "")}</span>
            {r && <span className={"tabular-nums " + (r.change24h >= 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{r.change24h >= 0 ? "+" : ""}{r.change24h.toFixed(2)}%</span>}
          </button>;
        })}
      </div>
    </header>

    <div className="mx-auto max-w-[1800px] space-y-3 px-2 py-2 md:px-3 md:py-3 lg:px-5 lg:py-4">
      <section className="ha-panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 bg-[radial-gradient(80%_140%_at_0%_0%,rgba(34,200,245,.1),transparent_60%)] px-3 py-3 md:px-4 md:py-3.5">
          <div className="flex items-center gap-3">
            <CoinIcon symbol={symbol} size={40}/>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-[22px] font-bold leading-none tracking-tight">{base}{symbol.endsWith("USDT") && <span className="text-[var(--ha-faint)]">/USDT</span>}</h1>
                <button type="button" onClick={() => toggle(symbol)} aria-pressed={starred} aria-label={starred ? "Hapus dari favorit" : "Tambah ke favorit"}
                  className={"rounded-md p-1 " + (starred ? "text-[var(--ha-warn)]" : "text-[var(--ha-faint)] hover:text-[var(--ha-ink)]")}><Star size={16} fill={starred ? "currentColor" : "none"}/></button>
              </div>
              <div className="mt-1 text-[11px] text-[var(--ha-faint)]">{FX_TAB.find(f => f.id === symbol)?.name ?? "Perpetual USDT"}</div>
            </div>
          </div>
          {price !== null && <div>
            <div className={"text-[26px] font-bold leading-none tabular-nums " + ((change ?? 0) >= 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{forex ? fxPrice(price) : formatPrice(price)}</div>
            {change !== null && <div className={"mt-1 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-semibold tabular-nums " + (change >= 0 ? "bg-[var(--ha-bull-soft)] text-[var(--ha-bull)]" : "bg-[var(--ha-bear-soft)] text-[var(--ha-bear)]")}>
              {change >= 0 ? <ArrowUpRight size={12}/> : <ArrowDownRight size={12}/>}{change >= 0 ? "+" : ""}{change.toFixed(2)}% · 24 jam</div>}
          </div>}
          {fxq && !row && <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-[12px]">
            {[["Tertinggi hari ini", fxq.high24h ? fxPrice(fxq.high24h) : "—"], ["Terendah hari ini", fxq.low24h ? fxPrice(fxq.low24h) : "—"]].map(([k, v]) => <div key={k}>
              <dt className="text-[10px] uppercase tracking-[.1em] text-[var(--ha-faint)]">{k}</dt><dd className="font-semibold tabular-nums">{v}</dd></div>)}
          </dl>}
          {row && <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-[12px] sm:grid-cols-4">
            {[["Tertinggi 24j", formatPrice(row.high24h)], ["Terendah 24j", formatPrice(row.low24h)], ["Volume 24j", compactUsd(row.turnover24h)],
              ["Funding / 8j", f8 === null ? "—" : `${(f8 * 100).toFixed(4)}%`]].map(([k, v]) => <div key={k}>
              <dt className="text-[10px] uppercase tracking-[.1em] text-[var(--ha-faint)]">{k}</dt>
              <dd className={"font-semibold tabular-nums " + (k.startsWith("Funding") && f8 !== null && Math.abs(f8) >= EXTREME_FUNDING_8H ? "text-[var(--ha-warn)]" : "")}>{v}</dd>
            </div>)}
          </dl>}
          <div className="flex w-full items-center gap-2 md:ml-auto md:w-auto">
            <div role="group" aria-label="Timeframe" className="ha-seg ha-no-scrollbar w-full justify-between overflow-x-auto md:w-auto">
              {timeframes.map(tf => <button key={tf} type="button" aria-pressed={timeframe === tf} onClick={() => setTimeframe(tf)} className="flex-1 md:flex-none">{tf.toUpperCase()}</button>)}
            </div>
            <button type="button" onClick={() => setFocus(v => !v)} aria-pressed={focus} title="Fokus chart (F)" className="hidden rounded-lg border border-[var(--ha-line)] p-2 text-[var(--ha-muted)] hover:text-[var(--ha-ink)] md:block">
              {focus ? <Minimize2 size={15}/> : <Maximize2 size={15}/>}</button>
          </div>
        </div>
      </section>

      <div className={focus ? "grid gap-3" : "grid gap-3 xl:grid-cols-[minmax(0,1fr)_370px]"}>
        <section className="ha-panel min-w-0 overflow-hidden">
          <TradingViewChart symbol={symbol} timeframe={timeframe} focus={focus}
            className={focus ? "relative h-[calc(100dvh-210px)] min-h-[480px] w-full" : "relative h-[440px] w-full md:h-[min(72vh,760px)] md:min-h-[460px] xl:h-full xl:min-h-[min(72vh,760px)]"}/>
        </section>
        {!focus && <InsightRail symbol={symbol} timeframe={timeframe} analysis={analysis} price={price} forex={forex} onRetry={() => setNonce(n => n + 1)}/>}
      </div>

      {!focus && !fxTab && universe.rows.length > 0 && <MarketTable rows={universe.rows} onPick={pick} selected={symbol}/>}
    </div>
  </main>;
}
