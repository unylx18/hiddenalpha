import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site-footer";
import { formatR } from "@/lib/trading/v2/closed-trade";
import { getClosedSignals, summarize, type ClosedSignal } from "@/lib/track-record";
import { JOURNEY, formatUsd, journey } from "@/lib/trading/v2/stake";
import { ENGINES, LIVE_ENGINES, isLiveEngine } from "@/lib/trading/v2/signal-feed";

export const metadata: Metadata = {
  title: "Track record",
  description: "Setiap sinyal Hidden Alpha yang sudah selesai: entry, stop loss, target, hasil dalam dolar dan waktunya.",
};
/** Always read the database. A cached page was able to keep saying "0 sinyal selesai" after closes had already landed. */
export const dynamic = "force-dynamic";

const px = (v: number | null) => {
  if (v === null || v === undefined) return "—";
  const n = Number(v);
  const d = n >= 1000 ? 1 : n >= 10 ? 2 : n >= 1 ? 4 : 6;
  return n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
};
const when = (iso: string | null) => iso
  ? new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
  : "—";
type Usd = (r: ClosedSignal) => number;
const money = (v: number) => "$" + Math.round(v).toLocaleString("en-US");
/** The journey account over these signals (risk 1% of equity at entry; entry time ~ signal time). */
const journeyOf = (rows: ClosedSignal[]) => journey(rows.map(r => ({ id: r.id, resultR: r.result_r === null ? null : Number(r.result_r), filledAt: r.signal_at, closedAt: r.closed_at })));

function EquityCurve({ rows }: { rows: ClosedSignal[] }) {
  const j = journeyOf(rows);
  const pts = [JOURNEY.start, ...j.curve.map(c => c.equity)];
  if (pts.length < 3) return null;
  const w = 800, h = 160, min = Math.min(JOURNEY.start, ...pts), max = Math.max(JOURNEY.start, ...pts), span = max - min || 1;
  const x = (i: number) => (i / (pts.length - 1)) * w;
  const y = (v: number) => h - ((v - min) / span) * h;
  const d = pts.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const last = j.pnl;
  return <figure className="ha-panel p-5">
    <figcaption className="mb-3 flex items-center justify-between text-[12px] text-[var(--ha-muted)]">
      <span>Journey {money(JOURNEY.start)}: saldo sekarang <b className="text-[var(--ha-ink)]">{money(j.equity)}</b></span>
      <span className={"text-[15px] font-bold tabular-nums " + (last > 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-ink)]")}>{formatUsd(last)} ({j.pct >= 0 ? "+" : ""}{j.pct.toLocaleString("id-ID", { maximumFractionDigits: 2 })}%)</span>
    </figcaption>
    <svg viewBox={`0 0 ${w} ${h}`} className="h-40 w-full" preserveAspectRatio="none" role="img" aria-label={`Perjalanan hasil, sekarang ${formatUsd(last)}`}>
      <defs><linearGradient id="trc" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--ha-bull)" stopOpacity=".35"/><stop offset="1" stopColor="var(--ha-bull)" stopOpacity="0"/></linearGradient></defs>
      <line x1="0" x2={w} y1={y(JOURNEY.start)} y2={y(JOURNEY.start)} stroke="var(--ha-line-strong)" strokeDasharray="4 4"/>
      {last > 0 && <path d={`${d} L${w},${y(JOURNEY.start)} L0,${y(JOURNEY.start)} Z`} fill="url(#trc)"/>}
      <path d={d} fill="none" stroke={last >= 0 ? "var(--ha-bull)" : "var(--ha-muted)"} strokeWidth="2.5" vectorEffect="non-scaling-stroke"/>
    </svg>
  </figure>;
}

function SignalTable({ rows, usd }: { rows: ClosedSignal[]; usd: Usd }) {
  return <>
  <ul className="ha-panel mt-5 divide-y divide-[var(--ha-line)] md:hidden">
    {rows.length === 0 && <li className="px-4 py-8 text-center text-[13px] text-[var(--ha-muted)]">Belum ada sinyal yang selesai.</li>}
    {rows.map(r => {
      const v = usd(r), win = v > 0;
      return <li key={r.id} className={"flex items-center gap-3 px-4 py-3 " + (win ? "bg-[linear-gradient(90deg,rgba(31,196,127,.14),transparent_75%)] shadow-[inset_3px_0_0_var(--ha-bull)]" : "opacity-75")}>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2"><b>{r.symbol.replace("USDT", "")}</b>
            <span className={"rounded px-1.5 py-0.5 text-[10px] font-bold " + (r.side === "LONG" ? "bg-[var(--ha-bull-soft)] text-[var(--ha-bull)]" : "bg-[var(--ha-bear-soft)] text-[var(--ha-bear)]")}>{r.side}</span></div>
          <div className="mt-0.5 text-[11px] text-[var(--ha-faint)]">{when(r.signal_at)} → {when(r.closed_at)}</div>
          <div className="text-[11px] tabular-nums text-[var(--ha-faint)]">Entry {px(r.entry)} · exit {px(r.exit_price)}</div>
        </div>
        <span className="text-right">
          {win ? <span className="block text-[17px] font-bold tabular-nums text-[var(--ha-bull)] [text-shadow:0_0_14px_rgba(31,196,127,.45)]">{formatUsd(v)}</span>
            : <span className="block text-[13px] tabular-nums text-[var(--ha-bear)]">{formatUsd(v)}</span>}
          <span className={"block text-[11px] tabular-nums " + (win ? "text-[var(--ha-bull)]" : "text-[var(--ha-faint)]")}>{formatR(r.result_r === null ? null : Number(r.result_r))}</span>
        </span>
      </li>;
    })}
  </ul>
  <div className="ha-panel mt-5 hidden overflow-x-auto md:block">
    <table className="w-full min-w-[860px] text-left text-[13px]">
      <thead className="border-b border-[var(--ha-line)] text-[11px] uppercase tracking-wider text-[var(--ha-faint)]">
        <tr>{["Sinyal (WIB)", "Pair", "Posisi", "Entry", "Stop loss", "Target", "Exit", "Ditutup", "Hasil $ · R"].map(h => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr>
      </thead>
      <tbody>
        {rows.length === 0 && <tr><td colSpan={9} className="px-4 py-8 text-center text-[var(--ha-muted)]">Belum ada sinyal yang selesai.</td></tr>}
        {rows.map(r => {
          const v = usd(r), win = v > 0;
          return <tr key={r.id} className={"border-b border-[var(--ha-line)] last:border-b-0 " + (win ? "bg-[linear-gradient(90deg,rgba(31,196,127,.13),transparent_70%)] shadow-[inset_3px_0_0_var(--ha-bull)]" : "text-[var(--ha-muted)]")}>
            <td className="whitespace-nowrap px-4 py-3 text-[var(--ha-muted)]">{when(r.signal_at)}</td>
            <td className="px-4 py-3 font-semibold">{r.symbol.replace("USDT", "")}<span className="font-normal text-[var(--ha-faint)]">/USDT</span></td>
            <td className={"px-4 py-3 font-bold " + (win ? "" : "opacity-70 ") + (r.side === "LONG" ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{r.side}</td>
            <td className="px-4 py-3 tabular-nums">{px(r.entry)}</td>
            <td className="px-4 py-3 tabular-nums">{px(r.stop)}</td>
            <td className="px-4 py-3 tabular-nums">{r.take_profit === null ? <span className="text-[var(--ha-cyan)]">Trailing</span> : px(r.take_profit)}</td>
            <td className="px-4 py-3 tabular-nums">{px(r.exit_price)}</td>
            <td className="whitespace-nowrap px-4 py-3 text-[var(--ha-muted)]">{when(r.closed_at)}</td>
            <td className="whitespace-nowrap px-4 py-3">{win
              ? <span className="text-[16px] font-bold tabular-nums text-[var(--ha-bull)] [text-shadow:0_0_14px_rgba(31,196,127,.45)]">{formatUsd(v)}</span>
              : <span className="tabular-nums text-[var(--ha-bear)] opacity-70">{formatUsd(v)}</span>}
              <span className={"block text-[11px] tabular-nums " + (win ? "text-[var(--ha-bull)]" : "text-[var(--ha-faint)]")}>{formatR(r.result_r === null ? null : Number(r.result_r))}</span>
            </td>
          </tr>;
        })}
      </tbody>
    </table>
  </div>
  </>;
}

function Stats({ rows, usd }: { rows: ClosedSignal[]; usd: Usd }) {
  const s = summarize(rows);
  const total = rows.reduce((a, r) => a + usd(r), 0);
  const best = rows.reduce((b, r) => Math.max(b, usd(r)), 0);
  return <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
    {[
      ["Sinyal selesai", String(s.closed), false],
      ["Win rate", s.winRate === null ? "—" : `${Math.round(s.winRate * 100)}%`, false],
      ["Total hasil", s.closed ? formatUsd(total) : "—", total > 0],
      ["Profit terbesar", best > 0 ? formatUsd(best) : "—", best > 0],
    ].map(([k, v, good]) => <div key={String(k)} className="ha-panel p-4">
      <div className="text-[11px] uppercase tracking-wider text-[var(--ha-faint)]">{k}</div>
      <div className={"mt-1 text-[24px] font-bold tabular-nums " + (good ? "text-[var(--ha-bull)]" : "")}>{v}</div>
    </div>)}
  </div>;
}

export default async function TrackRecordPage() {
  const all = await getClosedSignals(500);
  const rows = all ? all.filter(r => isLiveEngine(r.engine ?? "alpha-v1")) : null;
  const archive = all ? all.filter(r => (r.engine ?? "alpha-v1") === "alpha-v1") : [];
  const j = journeyOf(rows ?? []), ja = journeyOf(archive);
  const usd: Usd = r => j.byId.get(r.id) ?? 0;
  const usdArchive: Usd = r => ja.byId.get(r.id) ?? 0;

  return <div className="min-h-screen bg-[var(--ha-bg)] text-[var(--ha-ink)]">
    <SiteHeader/>
    <main className="mx-auto max-w-6xl px-4 py-8 md:px-5 md:py-12">
      <h1 className="text-[26px] font-bold tracking-tight md:text-[30px]">Track record</h1>
      <p className="mt-2 max-w-3xl text-[14px] leading-6 text-[var(--ha-muted)]">
        Setiap sinyal yang sudah selesai (menang, kalah, atau waktu habis), sama dengan baris tertutup di halaman Sinyal: harga keluar, waktu keluar, hasil dalam R dan dolar. Sinyal yang masih berjalan, dan yang tidak tereksekusi, tidak masuk ke sini.
      </p>
      <div className="mt-6 rounded-xl border border-[var(--ha-line-strong)] bg-[var(--ha-panel-2)] p-5 text-[13px] leading-6 text-[var(--ha-muted)]">
        <b className="text-[var(--ha-ink)]">Tiga kategori sinyal, dicatat terpisah.</b> {LIVE_ENGINES.map(id => `${ENGINES[id].name} (${ENGINES[id].perDay})`).join(", ")}. Trend Harian live sejak 3 Des 2026 dan punya uji historis terpanjang; Swing 4 Jam dan Intraday dipublikasikan setelahnya. Angka di bawah gabungan semua kategori, lalu per kategori.
      </div>

      {rows === null ? <p className="mt-8 rounded-xl border border-dashed border-[var(--ha-line-strong)] p-6 text-center text-[13px] text-[var(--ha-muted)]">Data track record sedang tidak bisa dimuat. Coba lagi sebentar lagi.</p> : <>
        <Stats rows={rows} usd={usd}/>
        <div className="mt-5"><EquityCurve rows={rows}/></div>
        {LIVE_ENGINES.map(id => {
          const mine = rows.filter(r => r.engine === id);
          return <section key={id} className="mt-10">
            <h2 className="text-[18px] font-bold">{ENGINES[id].name} <span className="text-[13px] font-normal text-[var(--ha-faint)]">· {ENGINES[id].tf} · {mine.length} sinyal selesai</span></h2>
            <p className="mt-1 text-[13px] text-[var(--ha-muted)]">{ENGINES[id].style}</p>
            {mine.length ? <><Stats rows={mine} usd={usd}/><SignalTable rows={mine} usd={usd}/></>
              : <p className="mt-3 rounded-xl border border-dashed border-[var(--ha-line-strong)] p-5 text-center text-[13px] text-[var(--ha-muted)]">Belum ada sinyal yang selesai di kategori ini.</p>}
          </section>;
        })}
        <p className="mt-4 text-[11px] leading-5 text-[var(--ha-faint)]">Angka dolar adalah simulasi journey: modal awal {money(JOURNEY.start)} yang otomatis mengikuti semua sinyal dengan risiko {JOURNEY.riskPct}% dari saldo per sinyal (profit ikut diputar), sebelum biaya exchange. Hasil sebelumnya tidak menjamin hasil berikutnya.</p>

        {archive.length > 0 && <details className="mt-10 rounded-xl border border-[var(--ha-line)] p-5">
          <summary className="cursor-pointer text-[15px] font-semibold">Arsip: Alpha v1 (sinyal 1 jam, diganti 3 Des 2026) · {archive.length} sinyal</summary>
          <p className="mt-3 text-[13px] leading-6 text-[var(--ha-muted)]">Engine generasi pertama. Diganti Trend Harian; semua sinyalnya tetap disimpan.</p>
          <Stats rows={archive} usd={usdArchive}/>
          <SignalTable rows={archive} usd={usdArchive}/>
        </details>}
      </>}

      <div className="ha-panel mt-10 flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <h2 className="text-[17px] font-bold">Dapat sinyal berikutnya secara live</h2>
          <p className="mt-1 text-[13px] text-[var(--ha-muted)]">Lengkap dengan entry, stop, exit trailing, ukuran posisi berbasis risiko dan alert Telegram. Gratis 7 hari.</p>
        </div>
        <Link href="/signup" className="ha-btn-primary">Coba gratis <ArrowRight size={15}/></Link>
      </div>
    </main>
    <SiteFooter/>
  </div>;
}
