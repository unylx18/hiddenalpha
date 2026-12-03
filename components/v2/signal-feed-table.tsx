"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Archive, Check, CircleDot, Loader2, RefreshCw, TrendingUp, UserPlus, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ACTIVE_ENGINE, ENGINES, MAX_LEVERAGE, feedStats, leverageForRisk, minutesLeft, sizeLabel, stopDistancePct, wibTime, type FeedSignal } from "@/lib/trading/v2/signal-feed";
import SignalBell from "./signal-bell";
import { fetchEngineFeed, formatPrice, useSignalFeed, type EngineStat } from "./use-signal-feed";

type Filter = "all" | "active" | "closed";
const FILTER_LABEL: Record<Filter, string> = { all: "Semua", active: "Aktif", closed: "Track record" };
const CLOSED = new Set(["WIN", "LOSS", "TIMEOUT"]);

/** Track record of live signals: cumulative R curve plus a per-pair breakdown. */
function TrackRecordPanel({ items }: { items: FeedSignal[] }) {
  const closed = items.filter(s => CLOSED.has(s.status) && s.closedAt)
    .sort((a, b) => Date.parse(a.closedAt!) - Date.parse(b.closedAt!));
  if (!closed.length) return null;
  let run = 0;
  const curve = closed.map(s => (run += s.resultR ?? 0));
  const lo = Math.min(0, ...curve), hi = Math.max(0, ...curve), span = hi - lo || 1;
  const W = 600, Ht = 120;
  const x = (i: number) => (closed.length === 1 ? W : (i / (closed.length - 1)) * W);
  const y = (v: number) => Ht - ((v - lo) / span) * Ht;
  const path = curve.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const pairs = new Map<string, { n: number; w: number; r: number }>();
  for (const s of closed) {
    const p = pairs.get(s.symbol) ?? { n: 0, w: 0, r: 0 };
    p.n++; if ((s.resultR ?? 0) > 0) p.w++; p.r += s.resultR ?? 0;
    pairs.set(s.symbol, p);
  }
  const rows = [...pairs.entries()].sort((a, b) => b[1].r - a[1].r);
  const avg = run / closed.length;
  return <div className="grid gap-4 border-b border-[var(--ha-line)] px-4 py-4 lg:grid-cols-[1.4fr_1fr]">
    <div>
      <div className="flex items-baseline justify-between">
        <div className="text-[12px] font-semibold text-[var(--ha-muted)]">Kurva hasil (kumulatif R, {closed.length} trade)</div>
        <div className={"text-[12px] font-semibold tabular-nums " + (avg >= 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{avg >= 0 ? "+" : ""}{avg.toFixed(2)}R / trade</div>
      </div>
      <svg viewBox={`0 0 ${W} ${Ht}`} preserveAspectRatio="none" className="mt-2 h-[120px] w-full" role="img" aria-label="Kurva hasil kumulatif dalam R">
        <line x1="0" x2={W} y1={y(0)} y2={y(0)} stroke="var(--ha-line-strong)" strokeDasharray="4 4"/>
        <path d={path} fill="none" stroke={run >= 0 ? "var(--ha-bull)" : "var(--ha-bear)"} strokeWidth="2" vectorEffect="non-scaling-stroke"/>
      </svg>
      <Link href="/track-record" className="mt-2 inline-block text-[12px] font-semibold text-[var(--ha-cyan)] hover:underline">Lihat halaman track record publik →</Link>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[12px]">
        <thead className="text-[10px] uppercase tracking-[.12em] text-[var(--ha-faint)]"><tr><th className="py-1.5">Pair</th><th>Trade</th><th>Win</th><th className="text-right">Net R</th></tr></thead>
        <tbody>{rows.map(([sym, p]) => <tr key={sym} className="border-t border-[var(--ha-line)]">
          <td className="py-1.5 font-semibold">{sym.replace("USDT", "")}</td>
          <td className="tabular-nums">{p.n}</td>
          <td className="tabular-nums">{Math.round((p.w / p.n) * 100)}%</td>
          <td className={"text-right tabular-nums " + (p.r >= 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{p.r >= 0 ? "+" : ""}{p.r.toFixed(2)}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </div>;
}

const fmtTime = (iso: string | null) => iso
  ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })
  : "—";

function tzLabel() {
  const m = -new Date().getTimezoneOffset();
  const sign = m >= 0 ? "+" : "-";
  return `UTC${sign}${Math.floor(Math.abs(m) / 60)}${Math.abs(m) % 60 ? ":" + String(Math.abs(m) % 60).padStart(2, "0") : ""}`;
}

function Status({ s, now }: { s: FeedSignal; now: number }) {
  const pct = s.resultPct ?? 0;
  const sign = (v: number) => (v > 0 ? "+" : "") + v.toFixed(2);
  if (s.status === "PENDING") {
    const left = minutesLeft(s.validUntil, now);
    return <span className="inline-flex flex-col text-[var(--ha-warn)]">
      <span className="inline-flex items-center gap-1.5"><CircleDot size={12}/>Menunggu entry</span>
      {s.validUntil && <span className="text-[11px] tabular-nums opacity-90">Valid s/d {wibTime(s.validUntil)} WIB{left !== null ? ` · ${left} mnt lagi` : ""}</span>}
    </span>;
  }
  if (s.status === "OPEN") return <span className="inline-flex flex-col text-[var(--ha-cyan)]">
    <span className="inline-flex items-center gap-1.5"><span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--ha-cyan)] opacity-60"/><span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--ha-cyan)]"/></span>On running</span>
    {s.exitLevel !== null && <span className="text-[11px] tabular-nums text-[var(--ha-muted)]">Exit kalau close harian {s.side === "LONG" ? "<" : ">"} {formatPrice(s.exitLevel)}</span>}
  </span>;
  if (s.status === "EXPIRED") return <span className="text-[var(--ha-faint)]">Tidak valid · entry tidak tersentuh</span>;
  const win = (s.resultR ?? 0) > 0;
  const label = s.exitReason === "channel" ? "Exit trailing" : s.exitReason === "stop" ? "Stop kena"
    : s.status === "WIN" ? "TP kena" : s.status === "LOSS" ? "SL kena" : "Ditutup (waktu)";
  return <span className={win ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]"}>
    <b>{label}</b> <span className="tabular-nums">{sign(pct)}%</span>
    <span className="block text-[11px] opacity-80 tabular-nums">{sign(s.resultR ?? 0)}R · {sign((s.resultR ?? 0))}% modal pada risiko 1%{s.ambiguous ? " · candle sama" : ""}{s.closedAt && s.filledAt ? ` · ${Math.max(1, Math.round((Date.parse(s.closedAt) - Date.parse(s.filledAt)) / 86_400_000))} hari` : ""}</span>
  </span>;
}

/** Position size for 1% account risk, with the leverage that needs (never above MAX_LEVERAGE). */
function SizeCell({ s }: { s: FeedSignal }) {
  const lev = leverageForRisk(s, 1);
  return <span className="inline-flex flex-col">
    <span className="font-medium text-[var(--ha-ink)]">{sizeLabel(s, 1)}</span>
    <span className={"text-[11px] " + (lev ? "text-[var(--ha-faint)]" : "text-[var(--ha-warn)]")}>
      SL {stopDistancePct(s).toLocaleString("id-ID", { maximumFractionDigits: 2 })}% · {lev ? `lev ${lev}x` : `butuh > ${MAX_LEVERAGE}x, kecilkan risiko`}
    </span>
  </span>;
}

/** "Follow this signal": the user marks they are taking it (they still execute on their own exchange). */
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
  const count = <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ha-faint)]"><Users size={12}/>{s.followers} orang mengikuti</span>;
  if (!active) return s.followers ? count : null;
  return <div className="flex flex-col items-start gap-1">
    <button type="button" onClick={toggle} disabled={busy} aria-pressed={s.following}
      className={"inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[12px] font-semibold transition disabled:opacity-50 " +
        (s.following ? "border-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)] text-[var(--ha-cyan)]" : "border-[var(--ha-line-strong)] text-[var(--ha-ink)] hover:border-[var(--ha-cyan)]")}>
      {busy ? <Loader2 size={12} className="animate-spin"/> : s.following ? <Check size={12}/> : <UserPlus size={12}/>}
      {s.following ? "Diikuti" : "Follow signal"}
    </button>
    {count}
  </div>;
}

/** Honest description of the active engine, with the expectations from its 2021-2026 test. */
function EngineCard({ stat, archived }: { stat: EngineStat | undefined; archived: EngineStat | undefined }) {
  const since = stat?.first_signal ? new Date(stat.first_signal).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "3 Des 2026";
  return <section className="ha-panel overflow-hidden">
    <div className="grid gap-0 lg:grid-cols-[1.3fr_1fr]">
      <div className="p-5">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--ha-cyan-soft)] text-[var(--ha-cyan)]"><TrendingUp size={17}/></span>
          <div>
            <div className="text-[15px] font-semibold">Engine aktif: Trend Harian</div>
            <div className="text-[12px] text-[var(--ha-faint)]">Live sejak {since} · 29 pair · cek setiap hari 08:05 WIB</div>
          </div>
        </div>
        <p className="mt-3 text-[13px] leading-6 text-[var(--ha-muted)]">
          Masuk saat close harian menembus high/low 20 hari. Stop awal 2× ATR harian. Tidak ada TP tetap: posisi ditutup saat close harian berbalik melewati low/high 10 hari, jadi tren besar dibiarkan berjalan.
        </p>
        <p className="mt-2 text-[12px] leading-5 text-[var(--ha-faint)]">Track record di bawah dimulai dari nol untuk engine ini. Harga entry = open candle 1 jam pertama setelah close harian.</p>
      </div>
      <div className="border-t border-[var(--ha-line)] bg-[var(--ha-panel-2)] p-5 lg:border-l lg:border-t-0">
        <div className="ha-label">Hasil uji 2021 – Nov 2026 (bukan janji)</div>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 text-[13px]">
          <div><dt className="text-[11px] text-[var(--ha-faint)]">Win rate</dt><dd className="font-semibold tabular-nums">32%</dd></div>
          <div><dt className="text-[11px] text-[var(--ha-faint)]">Rata-rata menang / kalah</dt><dd className="font-semibold tabular-nums"><span className="text-[var(--ha-bull)]">+1,9R</span> / <span className="text-[var(--ha-bear)]">−0,8R</span></dd></div>
          <div><dt className="text-[11px] text-[var(--ha-faint)]">Rata-rata per trade</dt><dd className="font-semibold tabular-nums">+0,10R setelah biaya</dd></div>
          <div><dt className="text-[11px] text-[var(--ha-faint)]">Rentetan kalah terpanjang</dt><dd className="font-semibold tabular-nums text-[var(--ha-warn)]">20 trade</dd></div>
        </dl>
        <p className="mt-3 text-[11px] leading-5 text-[var(--ha-faint)]">Kebanyakan trade kalah kecil; untung datang dari sedikit tren besar. Tiga dari enam tahun uji rugi. Pakai risiko kecil per trade (0,5–1%).</p>
        {archived && archived.closed > 0 && <p className="mt-3 flex items-start gap-1.5 border-t border-[var(--ha-line)] pt-3 text-[11px] leading-5 text-[var(--ha-faint)]">
          <Archive size={12} className="mt-0.5 shrink-0"/>Engine lama (Alpha v1, 1 jam) dihentikan 3 Des 2026 setelah {archived.closed} trade, {archived.wins} menang, {Number(archived.net_r) > 0 ? "+" : ""}{Number(archived.net_r).toFixed(1)}R. Datanya tetap ada di tab Arsip.
        </p>}
      </div>
    </div>
  </section>;
}

export default function SignalFeedTable() {
  const feed = useSignalFeed(30_000);
  const [filter, setFilter] = useState<Filter>("all");
  const [view, setView] = useState<"active" | "archive">("active");
  const [archive, setArchive] = useState<{ items: FeedSignal[]; error: string; loading: boolean } | null>(null);
  const tz = useMemo(() => tzLabel(), []);
  useEffect(() => {
    if (view !== "archive" || archive) return;
    let alive = true;
    fetchEngineFeed("alpha-v1")
      .then(r => { if (alive) setArchive({ items: r.items, error: "", loading: false }); })
      .catch(e => { if (alive) setArchive({ items: [], error: e instanceof Error ? e.message : "Arsip tidak tersedia", loading: false }); });
    return () => { alive = false; };
  }, [view, archive]);
  const items = view === "active" ? feed.items : archive?.items ?? [];
  const rows = items.filter(s => filter === "all" ? true
    : filter === "active" ? s.status === "PENDING" || s.status === "OPEN"
    : !(s.status === "PENDING" || s.status === "OPEN"));
  const st = view === "active" ? feed.stats : feedStats(items);
  const engineStat = feed.engines.find(e => e.engine === ACTIVE_ENGINE);
  const archivedStat = feed.engines.find(e => e.engine === "alpha-v1");
  const loading = view === "active" ? feed.loading : !archive;
  const error = view === "active" ? feed.error : archive?.error ?? "";

  return <main className="min-w-0">
        <header className="sticky top-14 z-30 flex items-center gap-3 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] px-4 py-3 backdrop-blur-xl lg:top-0 lg:px-6">
          <div>
            <h1 className="text-[18px] font-semibold tracking-tight">Sinyal</h1>
            <p className="text-[11px] text-[var(--ha-faint)]">Dari candle harian yang sudah tutup · dilacak sampai stop atau exit trailing</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <div className="ha-seg">
              <button type="button" aria-pressed={view === "active"} onClick={() => setView("active")}>{ENGINES[ACTIVE_ENGINE].name}</button>
              <button type="button" aria-pressed={view === "archive"} onClick={() => setView("archive")}>Arsip</button>
            </div>
            <button type="button" onClick={feed.reload} title="Muat ulang" className="rounded-lg border border-[var(--ha-line)] p-2 text-[var(--ha-muted)] hover:text-[var(--ha-ink)]"><RefreshCw size={15}/></button>
            <span className="hidden lg:block"><SignalBell/></span>
          </div>
        </header>

        <div className="mx-auto max-w-[1400px] space-y-4 px-4 py-5 lg:px-6">
          {view === "active" ? <EngineCard stat={engineStat} archived={archivedStat}/>
            : <p className="flex items-start gap-2 rounded-xl border border-[var(--ha-line-strong)] bg-[var(--ha-panel-2)] px-4 py-3 text-[13px] leading-6 text-[var(--ha-muted)]">
                <Archive size={15} className="mt-1 shrink-0 text-[var(--ha-faint)]"/>
                <span><b className="text-[var(--ha-ink)]">Arsip Alpha v1 (sinyal 1 jam).</b> Dihentikan 3 Des 2026 karena rugi setelah biaya, baik di uji historis maupun live. Tidak ada data yang dihapus; sinyal yang masih berjalan diselesaikan sampai tutup.</span>
              </p>}

          <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              ["Win rate", st?.winRate === null || !st ? "—" : `${st.winRate}%`, st && st.closed ? `${st.wins} menang · ${st.losses} kalah` : "Belum ada trade selesai"],
              ["Trade selesai", st ? String(st.closed) : "—", view === "active" ? "Stop atau exit trailing" : "TP, SL atau waktu habis"],
              ["Hasil bersih", st ? `${st.totalR > 0 ? "+" : ""}${st.totalR}R` : "—", "Total R semua trade selesai"],
              ["Aktif sekarang", st ? String(st.active) : "—", "Posisi yang sedang berjalan"],
            ].map(([k, v, hint]) => <div key={k} className="ha-panel px-4 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">{k}</div>
              <div className={"mt-1 text-[24px] font-bold tabular-nums " + (k === "Hasil bersih" && st && st.closed ? (st.totalR >= 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]") : "")}>{v}</div>
              <div className="text-[11px] text-[var(--ha-faint)]">{hint}</div>
            </div>)}
          </section>

          <section className="ha-panel overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-[var(--ha-line)] px-4 py-3">
              {(["all", "active", "closed"] as Filter[]).map(f => <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
                className={"rounded-md px-3 py-1.5 text-[12px] font-semibold " + (filter === f ? "bg-[var(--ha-raised)] text-[var(--ha-ink)] shadow-[inset_0_0_0_1px_var(--ha-line-strong)]" : "text-[var(--ha-muted)] hover:text-[var(--ha-ink)]")}>{FILTER_LABEL[f]}</button>)}
              <span className="ml-auto text-[11px] text-[var(--ha-faint)]">Waktu dalam {tz}</span>
            </div>

            {filter === "closed" && <TrackRecordPanel items={items}/>}

            {error && <p className="px-4 py-10 text-center text-[13px] text-[var(--ha-muted)]">{error}</p>}
            {!error && !rows.length && <div className="px-4 py-12 text-center">
              <p className="text-[14px] font-medium">{loading ? "Memuat sinyal…" : view === "active" ? "Belum ada sinyal dari engine Trend Harian." : "Tidak ada sinyal di tampilan ini."}</p>
              {!loading && view === "active" && <p className="mx-auto mt-1 max-w-md text-[12px] leading-5 text-[var(--ha-faint)]">Engine memeriksa 29 pair setiap hari pukul 08:05 WIB setelah candle harian tutup. Rata-rata sekitar 7 sinyal per bulan; ada hari dan minggu tanpa sinyal sama sekali.</p>}
            </div>}

            {rows.length > 0 && <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-[13px]">
                <thead className="text-[11px] uppercase tracking-[.12em] text-[var(--ha-faint)]">
                  <tr className="border-b border-[var(--ha-line)]">
                    {["Waktu", "Pair", "Posisi", "Entry", "Target / exit", "Stop loss", "Ukuran · risiko 1%", "Mulai", "Status", "Follow"].map(h => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {rows.map(s => <tr key={s.id} className="border-b border-[var(--ha-line)] last:border-b-0 hover:bg-[var(--ha-panel-2)]">
                    <td className="px-4 py-3.5 text-[12px] text-[var(--ha-muted)] tabular-nums">{fmtTime(s.signalAt)}</td>
                    <td className="px-4 py-3.5"><Link href={`/terminal?symbol=${s.symbol}&tf=${s.timeframe === "1d" ? "1d" : "1h"}`} className="hover:text-[var(--ha-cyan)]"><b>{s.symbol.replace("USDT", "")}/USDT</b></Link><span className="ml-1.5 text-[11px] text-[var(--ha-faint)]">{s.timeframe}</span></td>
                    <td className={"px-4 py-3.5 font-bold tracking-wider " + (s.side === "LONG" ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{s.side}</td>
                    <td className="px-4 py-3.5 tabular-nums">{formatPrice(s.entry)}</td>
                    <td className="px-4 py-3.5 tabular-nums">{s.takeProfit !== null
                      ? <span className="text-[var(--ha-bull)]">{formatPrice(s.takeProfit)}</span>
                      : <span className="inline-flex flex-col"><span className="font-medium text-[var(--ha-cyan)]">Trailing</span><span className="text-[11px] text-[var(--ha-faint)]">channel 10 hari</span></span>}</td>
                    <td className="px-4 py-3.5 tabular-nums text-[var(--ha-bear)]">{formatPrice(s.stop)}</td>
                    <td className="px-4 py-3.5 tabular-nums"><SizeCell s={s}/></td>
                    <td className="px-4 py-3.5 text-[12px] text-[var(--ha-muted)] tabular-nums">{fmtTime(s.filledAt)}{s.closedAt && s.filledAt && <span className="block text-[11px] text-[var(--ha-faint)]">tutup {fmtTime(s.closedAt)}</span>}</td>
                    <td className="px-4 py-3.5"><Status s={s} now={feed.updatedAt ?? 0}/></td>
                    <td className="px-4 py-3.5">{view === "active" ? <Follow s={s} onChange={() => void feed.reload()}/> : null}</td>
                  </tr>)}
                </tbody>
              </table>
            </div>}
          </section>
          <p className="text-[11px] leading-5 text-[var(--ha-faint)]">
            Ukuran posisi dihitung dari risiko: dengan risiko 1% modal, posisi = 1% ÷ jarak stop. Leverage tidak pernah disarankan di atas {MAX_LEVERAGE}x. Stop dicek pada candle 1 jam; kalau harga gap melewati stop, keluar di harga open. R sebelum biaya dan funding (rata-rata sekitar 0,03R per trade di uji). Bukan saran keuangan.
          </p>
        </div>
      </main>;
}
