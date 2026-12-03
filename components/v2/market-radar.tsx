"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, RefreshCw, Search, Star } from "lucide-react";
import CoinIcon from "./coin-icon";
import RadarAlertsPanel from "./radar-alerts-panel";
import { createClient } from "@/lib/supabase/client";
import { useUniverse } from "./use-universe";
import { squarify } from "@/lib/trading/v2/treemap";
import {
  compactUsd, formatPrice, funding8h, EXTREME_FUNDING_8H, type MarketPulse, type RadarRow,
} from "@/lib/trading/v2/market-pulse";

type Tab = "all" | "fav" | "gainers" | "losers" | "funding" | "oi";
type SortKey = "turnover24h" | "change24h" | "price" | "openInterest" | "funding" | "rangePos" | "symbol";
const TABS: [Tab, string][] = [["all", "Semua"], ["fav", "Favorit"], ["gainers", "Naik"], ["losers", "Turun"], ["funding", "Funding ekstrem"], ["oi", "Open interest"]];
const FAV_KEY = "hiddenalpha:favorites";
/** Movers and heatmap only use liquid markets so illiquid spikes don't dominate. */
const LIQUID = 5_000_000;

const pct = (v: number, d = 2) => `${v > 0 ? "+" : ""}${v.toFixed(d)}%`;
const tone = (v: number) => v > 0 ? "text-[var(--ha-bull)]" : v < 0 ? "text-[var(--ha-bear)]" : "text-[var(--ha-muted)]";
function heat(change: number) {
  const m = Math.min(1, Math.abs(change) / 8);
  if (Math.abs(change) < 0.05) return "hsl(205 30% 14%)";
  return change > 0 ? `hsl(152 ${45 + 25 * m}% ${13 + 17 * m}%)` : `hsl(355 ${45 + 30 * m}% ${14 + 18 * m}%)`;
}
const terminalHref = (symbol: string) => `/terminal?symbol=${symbol}&tf=1h`;

const SYMBOL_RE = /^[A-Z0-9]{2,24}USDT$/;

/**
 * Favourites live in this browser and, when signed in, in the account (ha_watchlist), so they
 * follow the user across devices and drive the Telegram alerts. First load merges both sides.
 */
function useFavorites() {
  const [fav, setFav] = useState<string[]>([]);
  const userRef = useRef<string | null>(null);
  const save = (next: string[]) => { try { window.localStorage.setItem(FAV_KEY, JSON.stringify(next)); } catch { /* ignore */ } };
  useEffect(() => {
    let alive = true;
    let local: string[] = [];
    try { const v = JSON.parse(window.localStorage.getItem(FAV_KEY) ?? "[]"); if (Array.isArray(v)) local = v.filter((x): x is string => typeof x === "string" && SYMBOL_RE.test(x)).slice(0, 200); } catch { /* ignore */ }
    const t = window.setTimeout(() => { if (alive) setFav(local); }, 0);
    (async () => {
      const db = createClient();
      const { data: { user } } = await db.auth.getUser();
      if (!user || !alive) return;
      userRef.current = user.id;
      const { data } = await db.from("ha_watchlist").select("symbol").order("created_at");
      if (!alive || !data) return;
      const remote = data.map(r => r.symbol as string);
      const missing = local.filter(s => !remote.includes(s));
      if (missing.length) await db.from("ha_watchlist").upsert(missing.map(symbol => ({ user_id: user.id, symbol })), { onConflict: "user_id,symbol", ignoreDuplicates: true });
      const merged = [...remote, ...missing].slice(0, 200);
      if (alive) { setFav(merged); save(merged); }
    })().catch(() => { /* stays local-only */ });
    return () => { alive = false; window.clearTimeout(t); };
  }, []);
  const toggle = (s: string) => {
    const on = !fav.includes(s);
    const next = on ? [...fav, s] : fav.filter(x => x !== s);
    setFav(next);
    save(next);
    const uid = userRef.current;
    if (!uid) return;
    const table = createClient().from("ha_watchlist");
    void (on ? table.upsert({ user_id: uid, symbol: s }, { onConflict: "user_id,symbol", ignoreDuplicates: true }) : table.delete().eq("user_id", uid).eq("symbol", s));
  };
  return { fav, toggle };
}

function PulseCard({ pulse, fetchedAt, stale }: { pulse: MarketPulse | null; fetchedAt: string | null; stale: boolean }) {
  if (!pulse) return <section className="ha-panel p-5"><div className="ha-skeleton h-6 w-64"/><div className="ha-skeleton mt-3 h-4 w-full max-w-xl"/>
    <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-5">{Array.from({ length: 5 }, (_, i) => <div key={i} className="ha-skeleton h-16"/>)}</div></section>;
  const moodStyle = pulse.mood === "risk-on" ? "border-[var(--ha-bull-line)] bg-[var(--ha-bull-soft)] text-[var(--ha-bull)]"
    : pulse.mood === "risk-off" ? "border-[var(--ha-bear-line)] bg-[var(--ha-bear-soft)] text-[var(--ha-bear)]"
    : "border-[var(--ha-line-strong)] bg-[var(--ha-raised)] text-[var(--ha-muted)]";
  const upW = pulse.pairs ? (pulse.advancing / pulse.pairs) * 100 : 0, downW = pulse.pairs ? (pulse.declining / pulse.pairs) * 100 : 0;
  const f = pulse.avgFunding8h;
  return <section className="ha-panel relative overflow-hidden p-4 md:p-5">
    <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-[radial-gradient(closest-side,rgba(34,200,245,.12),transparent)]"/>
    <div className="relative flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className={"rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider " + moodStyle}>{pulse.mood === "mixed" ? "Campur" : pulse.mood}</span>
          <span className="flex items-center gap-1.5 text-[11px] text-[var(--ha-faint)]"><span className="ha-live-dot"/>{stale ? "Data tertunda" : "Live"}{fetchedAt ? ` · ${new Date(fetchedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}` : ""}</span>
        </div>
        <h2 className="mt-2 text-[19px] font-semibold tracking-tight md:text-[22px]">{pulse.headline}</h2>
        <p className="mt-1 max-w-3xl text-[13px] leading-6 text-[var(--ha-muted)]">{pulse.detail}.</p>
      </div>
    </div>
    <div className="relative mt-4 grid grid-cols-3 gap-2 md:mt-5 md:grid-cols-5 md:gap-3">
      <div className="col-span-3 rounded-xl border border-[var(--ha-line)] bg-[var(--ha-panel-2)] p-3.5">
        <div className="ha-label">Breadth 24 jam</div>
        <div className="mt-2 flex items-baseline justify-between text-[13px] tabular-nums">
          <span className="text-[var(--ha-bull)]">{pulse.advancing} naik</span>
          <span className="text-[var(--ha-bear)]">{pulse.declining} turun</span>
        </div>
        <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-[var(--ha-raised)]">
          <div style={{ width: `${upW}%` }} className="bg-[var(--ha-bull)]"/>
          <div style={{ width: `${100 - upW - downW}%` }}/>
          <div style={{ width: `${downW}%` }} className="bg-[var(--ha-bear)]"/>
        </div>
      </div>
      <Stat label="BTC 24 jam" value={pulse.btcChange === null ? "—" : pct(pulse.btcChange)} cls={pulse.btcChange === null ? "" : tone(pulse.btcChange)}/>
      <Stat label="Volume 24 jam" value={compactUsd(pulse.turnover24h)} hint={`${pulse.pairs} perpetual`}/>
      <Stat label="Funding rata-rata" value={f === null ? "—" : `${(f * 100).toFixed(4)}%`} hint={`${pulse.extremeFunding} pair ekstrem · per 8 jam`} cls={f === null ? "" : f > 0.0002 ? "text-[var(--ha-warn)]" : f < 0 ? "text-[var(--ha-cyan)]" : ""}/>
    </div>
  </section>;
}
function Stat({ label, value, hint, cls = "" }: { label: string; value: string; hint?: string; cls?: string }) {
  return <div className="min-w-0 rounded-xl border border-[var(--ha-line)] bg-[var(--ha-panel-2)] p-2.5 md:p-3.5">
    <div className="ha-label truncate">{label}</div>
    <div className={"mt-1 text-[15px] font-semibold tabular-nums tracking-tight md:mt-1.5 md:text-[20px] " + cls}>{value}</div>
    {hint && <div className="mt-0.5 hidden text-[11px] text-[var(--ha-faint)] md:block">{hint}</div>}
  </div>;
}

function Heatmap({ rows, onOpen }: { rows: RadarRow[]; onOpen: (s: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const tiles = useMemo(() => squarify(rows.slice(0, 40), r => Math.sqrt(r.turnover24h), { x: 0, y: 0, w: box.w, h: box.h }), [rows, box]);
  return <div ref={ref} className="relative h-[340px] w-full overflow-hidden rounded-xl md:h-[400px]" role="list" aria-label="Heatmap 40 pair dengan volume terbesar">
    {!rows.length && <div className="ha-skeleton absolute inset-0"/>}
    {tiles.map(t => {
      const big = t.w > 90 && t.h > 56, mid = t.w > 54 && t.h > 34;
      return <button key={t.item.symbol} type="button" role="listitem" onClick={() => onOpen(t.item.symbol)}
        title={`${t.item.base}: ${pct(t.item.change24h)} · volume ${compactUsd(t.item.turnover24h)}`}
        style={{ left: t.x, top: t.y, width: t.w, height: t.h, background: heat(t.item.change24h) }}
        className="absolute flex flex-col items-center justify-center overflow-hidden border border-[var(--ha-bg)] text-center transition hover:z-10 hover:brightness-125 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-[var(--ha-cyan)]">
        {mid && <span className={"font-semibold leading-tight text-white " + (big ? "text-[15px]" : "text-[11px]")}>{t.item.base}</span>}
        {mid && <span className={"tabular-nums leading-tight text-white/80 " + (big ? "text-[13px]" : "text-[10px]")}>{pct(t.item.change24h)}</span>}
        {big && t.h > 84 && <span className="mt-0.5 text-[10px] tabular-nums text-white/55">{compactUsd(t.item.turnover24h)}</span>}
      </button>;
    })}
  </div>;
}

function Movers({ rows, onOpen }: { rows: RadarRow[]; onOpen: (s: string) => void }) {
  const liquid = rows.filter(r => r.turnover24h >= LIQUID);
  const up = [...liquid].sort((a, b) => b.change24h - a.change24h).slice(0, 5);
  const down = [...liquid].sort((a, b) => a.change24h - b.change24h).slice(0, 5);
  const List = ({ title, items, icon }: { title: string; items: RadarRow[]; icon: React.ReactNode }) =>
    <div>
      <div className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold text-[var(--ha-muted)]">{icon}{title}</div>
      <div className="space-y-1">
        {!items.length && Array.from({ length: 5 }, (_, i) => <div key={i} className="ha-skeleton h-9"/>)}
        {items.map(r => <button key={r.symbol} type="button" onClick={() => onOpen(r.symbol)}
          className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition hover:bg-[var(--ha-raised)]">
          <CoinIcon symbol={r.symbol} size={22}/>
          <span className="flex-1 text-[13px] font-medium">{r.base}</span>
          <span className="text-[12px] tabular-nums text-[var(--ha-muted)]">{formatPrice(r.price)}</span>
          <span className={"w-16 text-right text-[13px] font-semibold tabular-nums " + tone(r.change24h)}>{pct(r.change24h, 1)}</span>
        </button>)}
      </div>
    </div>;
  return <div className="grid gap-5">
    <List title="Naik terbesar" items={up} icon={<ArrowUp size={13} className="text-[var(--ha-bull)]"/>}/>
    <List title="Turun terbesar" items={down} icon={<ArrowDown size={13} className="text-[var(--ha-bear)]"/>}/>
    <p className="text-[11px] leading-5 text-[var(--ha-faint)]">Hanya pair dengan volume 24 jam di atas $5 juta, supaya lonjakan di pasar tipis tidak mendominasi.</p>
  </div>;
}

function RangeBar({ pos }: { pos: number | null }) {
  if (pos === null) return <span className="text-[var(--ha-faint)]">—</span>;
  return <span className="relative inline-block h-1.5 w-16 rounded-full bg-[var(--ha-raised)] align-middle" title={`${Math.round(pos * 100)}% dari range 24 jam`}>
    <span className="absolute top-1/2 h-2.5 w-1 -translate-y-1/2 rounded-full bg-[var(--ha-cyan)]" style={{ left: `calc(${pos * 100}% - 2px)` }}/>
  </span>;
}

export default function MarketRadar() {
  const router = useRouter();
  const u = useUniverse(true, 20_000);
  const { fav, toggle } = useFavorites();
  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "turnover24h", dir: -1 });
  const [limit, setLimit] = useState(40);
  const open = (s: string) => router.push(terminalHref(s));

  const rows = useMemo(() => {
    const query = q.trim().toUpperCase();
    let list = u.rows.filter(r => !query || r.base.includes(query));
    if (tab === "fav") list = list.filter(r => fav.includes(r.symbol));
    if (tab === "gainers") list = list.filter(r => r.turnover24h >= LIQUID && r.change24h > 0);
    if (tab === "losers") list = list.filter(r => r.turnover24h >= LIQUID && r.change24h < 0);
    if (tab === "funding") list = list.filter(r => Math.abs(funding8h(r) ?? 0) >= EXTREME_FUNDING_8H);
    const key = tab === "gainers" || tab === "losers" ? "change24h" : tab === "oi" ? "openInterest" : tab === "funding" ? "funding" : sort.key;
    const dir = tab === "losers" ? 1 : tab === "gainers" || tab === "oi" ? -1 : tab === "funding" ? -1 : sort.dir;
    const val = (r: RadarRow) => key === "funding" ? (tab === "funding" ? Math.abs(funding8h(r) ?? 0) : funding8h(r) ?? -Infinity)
      : key === "symbol" ? 0 : (r[key] ?? -Infinity) as number;
    return [...list].sort((a, b) => key === "symbol" ? dir * a.base.localeCompare(b.base) : dir * (val(a) - val(b)));
  }, [u.rows, q, tab, fav, sort]);

  const th = (key: SortKey, label: string, cls = "") => <th className={"px-3 py-2.5 font-medium " + cls}>
    <button type="button" onClick={() => { setTab(t => (t === "fav" ? t : "all")); setSort(s => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : key === "symbol" ? 1 : -1 })); }}
      className={"inline-flex items-center gap-1 hover:text-[var(--ha-ink)] " + (sort.key === key && (tab === "all" || tab === "fav") ? "text-[var(--ha-ink)]" : "")}>
      {label}{sort.key === key && (tab === "all" || tab === "fav") ? (sort.dir === -1 ? <ArrowDown size={11}/> : <ArrowUp size={11}/>) : null}
    </button>
  </th>;

  return <main className="min-w-0">
    <header className="sticky top-14 z-30 flex flex-wrap items-center gap-3 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] px-4 py-3 backdrop-blur-xl lg:top-0 lg:px-6">
      <div>
        <h1 className="text-[18px] font-semibold tracking-tight">Radar Pasar</h1>
        <p className="text-[12px] text-[var(--ha-faint)]">{u.rows.length ? `${u.rows.length} pasar crypto futures, diperbarui tiap 20 detik` : "Memuat pasar…"}</p>
      </div>
      <button type="button" onClick={() => void u.reload()} title="Muat ulang" className="ml-auto rounded-lg border border-[var(--ha-line)] p-2 text-[var(--ha-muted)] hover:text-[var(--ha-ink)]"><RefreshCw size={15}/></button>
    </header>

    <div className="mx-auto flex max-w-[1600px] flex-col gap-4 px-3 py-4 md:px-4 md:py-5 lg:px-6">
      {u.error && !u.rows.length && <p role="alert" className="rounded-xl border border-[var(--ha-bear-line)] bg-[var(--ha-bear-soft)] px-4 py-3 text-[13px] text-[var(--ha-bear)]">{u.error}</p>}
      <PulseCard pulse={u.pulse} fetchedAt={u.fetchedAt} stale={u.stale}/>

      <div className="order-3 grid gap-4 md:order-none xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="ha-panel p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-[14px] font-semibold">Heatmap · 40 pair teramai</h2>
            <span className="flex items-center gap-2 text-[11px] text-[var(--ha-faint)]">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: heat(-6) }}/>−6%
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: heat(0) }}/>0
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: heat(6) }}/>+6%
            </span>
          </div>
          <Heatmap rows={u.rows} onOpen={open}/>
          <p className="mt-2 text-[11px] text-[var(--ha-faint)]">Ukuran kotak mengikuti volume 24 jam, warna mengikuti perubahan harga 24 jam. Klik untuk membuka chart.</p>
        </section>
        <section className="ha-panel p-4"><Movers rows={u.rows} onOpen={open}/></section>
      </div>


      <section className="ha-panel order-2 overflow-hidden md:order-none">
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--ha-line)] px-3 py-3 md:px-4">
          <div className="ha-seg ha-no-scrollbar max-w-full overflow-x-auto" role="tablist">
            {TABS.map(([id, label]) => <button key={id} type="button" role="tab" aria-pressed={tab === id} aria-selected={tab === id} onClick={() => { setTab(id); setLimit(60); }}>
              {label}{id === "fav" && fav.length ? <span className="ml-1 text-[var(--ha-faint)]">{fav.length}</span> : null}
            </button>)}
          </div>
          <label className="flex w-full items-center gap-2 rounded-lg md:ml-auto md:w-auto md:min-w-[200px] border border-[var(--ha-line)] bg-[var(--ha-bg)] px-3 py-2 focus-within:border-[var(--ha-cyan)]">
            <Search size={14} className="text-[var(--ha-faint)]"/>
            <input value={q} onChange={e => { setQ(e.target.value); setLimit(60); }} placeholder="Cari koin, mis. PEPE" aria-label="Cari koin"
              className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-[var(--ha-faint)]"/>
          </label>
        </div>
        <ul className="md:hidden">
          {!u.rows.length && Array.from({ length: 8 }, (_, i) => <li key={i} className="px-3 py-2"><div className="ha-skeleton h-10"/></li>)}
          {u.rows.length > 0 && !rows.length && <li className="px-4 py-10 text-center text-[13px] text-[var(--ha-muted)]">{tab === "fav" ? "Belum ada favorit. Tekan ☆ untuk menyimpan koin di sini." : "Tidak ada pair yang cocok."}</li>}
          {rows.slice(0, limit).map(r => {
            const f = funding8h(r), starred = fav.includes(r.symbol), hot = f !== null && Math.abs(f) >= EXTREME_FUNDING_8H;
            return <li key={r.symbol} className="flex items-center border-b border-[var(--ha-line)] last:border-b-0">
              <button type="button" onClick={() => toggle(r.symbol)} aria-pressed={starred} aria-label={starred ? `Hapus ${r.base} dari favorit` : `Simpan ${r.base} ke favorit`}
                className={"grid h-14 w-11 shrink-0 place-items-center " + (starred ? "text-[var(--ha-warn)]" : "text-[var(--ha-faint)]")}><Star size={16} fill={starred ? "currentColor" : "none"}/></button>
              <Link href={terminalHref(r.symbol)} className="flex min-w-0 flex-1 items-center gap-2.5 py-2.5 pr-3 active:bg-[var(--ha-panel-2)]">
                <CoinIcon symbol={r.symbol} size={30}/>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold">{r.base}</span>
                  <span className={"block truncate text-[11px] " + (hot ? "text-[var(--ha-warn)]" : "text-[var(--ha-faint)]")}>Vol {compactUsd(r.turnover24h)}{f !== null ? ` · F ${(f * 100).toFixed(3)}%` : ""}</span>
                </span>
                <span className="text-right">
                  <span className="block text-[14px] font-semibold tabular-nums">{formatPrice(r.price)}</span>
                  <span className={"mt-0.5 inline-block min-w-[68px] rounded-md px-1.5 py-0.5 text-center text-[12px] font-semibold tabular-nums " + (r.change24h >= 0 ? "bg-[var(--ha-bull-soft)] text-[var(--ha-bull)]" : "bg-[var(--ha-bear-soft)] text-[var(--ha-bear)]")}>{pct(r.change24h)}</span>
                </span>
              </Link>
            </li>;
          })}
        </ul>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[860px] text-left text-[13px]">
            <thead className="text-[11px] uppercase tracking-[.08em] text-[var(--ha-faint)]">
              <tr className="border-b border-[var(--ha-line)]">
                <th className="w-10 px-3 py-2.5"><span className="sr-only">Favorit</span></th>
                {th("symbol", "Pair")}
                {th("price", "Harga", "text-right")}
                {th("change24h", "24 jam", "text-right")}
                {th("rangePos", "Range 24 jam", "text-center")}
                {th("turnover24h", "Volume", "text-right")}
                {th("openInterest", "Open interest", "text-right")}
                {th("funding", "Funding / 8j", "text-right")}
              </tr>
            </thead>
            <tbody>
              {!u.rows.length && Array.from({ length: 8 }, (_, i) => <tr key={i}><td colSpan={8} className="px-3 py-2"><div className="ha-skeleton h-8"/></td></tr>)}
              {u.rows.length > 0 && !rows.length && <tr><td colSpan={8} className="px-4 py-10 text-center text-[var(--ha-muted)]">
                {tab === "fav" ? "Belum ada favorit. Tekan ☆ di samping pair untuk menyimpannya di sini." : "Tidak ada pair yang cocok."}</td></tr>}
              {rows.slice(0, limit).map(r => {
                const f = funding8h(r);
                const starred = fav.includes(r.symbol);
                return <tr key={r.symbol} className="group border-b border-[var(--ha-line)] last:border-b-0 hover:bg-[var(--ha-panel-2)]">
                  <td className="px-3 py-2">
                    <button type="button" onClick={() => toggle(r.symbol)} aria-pressed={starred} aria-label={starred ? `Hapus ${r.base} dari favorit` : `Simpan ${r.base} ke favorit`}
                      className={"rounded p-1 transition " + (starred ? "text-[var(--ha-warn)]" : "text-[var(--ha-faint)] opacity-60 hover:opacity-100 group-hover:opacity-100")}>
                      <Star size={14} fill={starred ? "currentColor" : "none"}/>
                    </button>
                  </td>
                  <td className="px-3 py-2">
                    <Link href={terminalHref(r.symbol)} className="flex items-center gap-2.5">
                      <CoinIcon symbol={r.symbol} size={24}/>
                      <span><span className="font-semibold">{r.base}</span><span className="text-[var(--ha-faint)]">/USDT</span></span>
                    </Link>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatPrice(r.price)}</td>
                  <td className={"px-3 py-2 text-right font-medium tabular-nums " + tone(r.change24h)}>{pct(r.change24h)}</td>
                  <td className="px-3 py-2 text-center"><RangeBar pos={r.rangePos}/></td>
                  <td className="px-3 py-2 text-right tabular-nums text-[var(--ha-muted)]">{compactUsd(r.turnover24h)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-[var(--ha-muted)]">{compactUsd(r.openInterest)}</td>
                  <td className={"px-3 py-2 text-right tabular-nums " + (f === null ? "text-[var(--ha-faint)]" : Math.abs(f) >= EXTREME_FUNDING_8H ? (f > 0 ? "font-semibold text-[var(--ha-warn)]" : "font-semibold text-[var(--ha-cyan)]") : "text-[var(--ha-muted)]")}>
                    {f === null ? "—" : `${(f * 100).toFixed(4)}%`}{r.fundingHours && r.fundingHours !== 8 ? <span className="ml-1 text-[10px] text-[var(--ha-faint)]">({r.fundingHours}j)</span> : null}
                  </td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
        {rows.length > limit && <div className="border-t border-[var(--ha-line)] p-3 text-center">
          <button type="button" onClick={() => setLimit(l => l + 120)} className="ha-btn-ghost">Tampilkan {Math.min(120, rows.length - limit)} lagi · total {rows.length}</button>
        </div>}
        <p className="border-t border-[var(--ha-line)] px-4 py-3 text-[11px] leading-5 text-[var(--ha-faint)]">
          Funding dinormalkan ke periode 8 jam agar kontrak 1, 4 dan 8 jam bisa dibandingkan. Funding positif tinggi berarti posisi long membayar short (pasar ramai long); negatif sebaliknya. Ini data pasar, bukan sinyal beli atau jual.
        </p>
      </section>
      <div className="order-4 md:order-none"><RadarAlertsPanel favorites={fav.length}/></div>
    </div>
  </main>;
}
