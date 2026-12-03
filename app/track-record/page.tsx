import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site-footer";
import { MIN_SIGNALS_FOR_STATS, getClosedSignals, summarize, type ClosedSignal } from "@/lib/track-record";

export const metadata: Metadata = {
  title: "Track record",
  description: "Setiap sinyal Hidden Alpha yang sudah selesai: entry, stop loss, take profit, hasil dalam R dan waktunya. Menang maupun kalah, tidak ada yang dihapus.",
};
export const revalidate = 120;

const px = (v: number | null) => {
  if (v === null || v === undefined) return "—";
  const n = Number(v);
  const d = n >= 1000 ? 1 : n >= 10 ? 2 : n >= 1 ? 4 : 6;
  return n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
};
const when = (iso: string | null) => iso
  ? new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
  : "—";
const fmtR = (r: number) => `${r >= 0 ? "+" : ""}${r.toFixed(2)}R`;

function EquityCurve({ rows }: { rows: ClosedSignal[] }) {
  const pts = [...rows].reverse().reduce<number[]>((acc, r) => [...acc, (acc.at(-1) ?? 0) + Number(r.result_r ?? 0)], [0]);
  if (pts.length < 3) return null;
  const w = 800, h = 160, min = Math.min(0, ...pts), max = Math.max(0, ...pts), span = max - min || 1;
  const x = (i: number) => (i / (pts.length - 1)) * w;
  const y = (v: number) => h - ((v - min) / span) * h;
  const d = pts.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const last = pts.at(-1) ?? 0;
  return <figure className="ha-panel p-5">
    <figcaption className="mb-3 flex items-center justify-between text-[12px] text-[var(--ha-muted)]">
      <span>Kurva hasil kumulatif (R), dari sinyal pertama sampai terbaru</span>
      <span className={"font-bold tabular-nums " + (last >= 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{fmtR(last)}</span>
    </figcaption>
    <svg viewBox={`0 0 ${w} ${h}`} className="h-40 w-full" preserveAspectRatio="none" role="img" aria-label={`Kurva hasil kumulatif, sekarang ${fmtR(last)}`}>
      <line x1="0" x2={w} y1={y(0)} y2={y(0)} stroke="var(--ha-line-strong)" strokeDasharray="4 4"/>
      <path d={d} fill="none" stroke={last >= 0 ? "var(--ha-bull)" : "var(--ha-bear)"} strokeWidth="2.5" vectorEffect="non-scaling-stroke"/>
    </svg>
  </figure>;
}

function SignalTable({ rows }: { rows: ClosedSignal[] }) {
  return <div className="ha-panel mt-5 overflow-x-auto">
    <table className="w-full min-w-[860px] text-left text-[13px]">
      <thead className="border-b border-[var(--ha-line)] text-[11px] uppercase tracking-wider text-[var(--ha-faint)]">
        <tr>{["Sinyal (WIB)", "Pair", "Arah", "Entry", "Stop loss", "Target", "Exit", "Ditutup", "Hasil"].map(h => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr>
      </thead>
      <tbody>
        {rows.length === 0 && <tr><td colSpan={9} className="px-4 py-8 text-center text-[var(--ha-muted)]">Belum ada sinyal yang selesai.</td></tr>}
        {rows.map(r => {
          const res = Number(r.result_r ?? 0);
          const label = r.exit_reason === "channel" ? "Exit trailing" : r.exit_reason === "stop" ? "Stop" : r.status === "WIN" ? "TP" : r.status === "LOSS" ? "SL" : "Waktu habis";
          return <tr key={r.id} className="border-b border-[var(--ha-line)] last:border-b-0">
            <td className="whitespace-nowrap px-4 py-3 text-[var(--ha-muted)]">{when(r.signal_at)}</td>
            <td className="px-4 py-3 font-semibold">{r.symbol.replace("USDT", "")}<span className="text-[var(--ha-faint)]">/USDT · {r.timeframe}</span></td>
            <td className={"px-4 py-3 font-bold " + (r.side === "LONG" ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{r.side}</td>
            <td className="px-4 py-3 tabular-nums">{px(r.entry)}</td>
            <td className="px-4 py-3 tabular-nums">{px(r.stop)}</td>
            <td className="px-4 py-3 tabular-nums">{r.take_profit === null ? <span className="text-[var(--ha-cyan)]">Trailing</span> : px(r.take_profit)}</td>
            <td className="px-4 py-3 tabular-nums">{px(r.exit_price)}</td>
            <td className="whitespace-nowrap px-4 py-3 text-[var(--ha-muted)]">{when(r.closed_at)}</td>
            <td className="whitespace-nowrap px-4 py-3">
              <span className={"rounded-md px-2 py-0.5 text-[12px] font-bold tabular-nums " + (res > 0 ? "bg-[var(--ha-bull-soft)] text-[var(--ha-bull)]" : "bg-[var(--ha-bear-soft)] text-[var(--ha-bear)]")}>
                {label} · {fmtR(res)}
              </span>
            </td>
          </tr>;
        })}
      </tbody>
    </table>
  </div>;
}

function Stats({ rows }: { rows: ClosedSignal[] }) {
  const s = summarize(rows);
  return <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-5">
    {[
      ["Sinyal selesai", String(s.closed)],
      ["Win rate", s.winRate === null ? "—" : `${Math.round(s.winRate * 100)}%`],
      ["Hasil bersih", s.closed ? fmtR(s.netR) : "—"],
      ["Rata-rata per sinyal", s.avgR === null ? "—" : fmtR(s.avgR)],
      ["Drawdown terdalam", s.closed ? fmtR(s.maxDrawdown) : "—"],
    ].map(([k, v]) => <div key={k} className="ha-panel p-4">
      <div className="text-[11px] uppercase tracking-wider text-[var(--ha-faint)]">{k}</div>
      <div className="mt-1 text-[22px] font-bold tabular-nums">{v}</div>
    </div>)}
  </div>;
}

export default async function TrackRecordPage() {
  const all = await getClosedSignals(500);
  const rows = all ? all.filter(r => (r.engine ?? "alpha-v1") === "trend-d1") : null;
  const archive = all ? all.filter(r => (r.engine ?? "alpha-v1") === "alpha-v1") : [];
  const s = summarize(rows ?? []);
  const small = s.closed < MIN_SIGNALS_FOR_STATS;

  return <div className="min-h-screen bg-[var(--ha-bg)] text-[var(--ha-ink)]">
    <SiteHeader/>
    <main className="mx-auto max-w-6xl px-5 py-12">
      <h1 className="text-[30px] font-bold tracking-tight">Track record</h1>
      <p className="mt-2 max-w-3xl text-[14px] leading-6 text-[var(--ha-muted)]">
        Setiap sinyal live yang sudah selesai, persis seperti yang dikirim ke pelanggan. Menang maupun kalah, tidak ada yang dihapus atau diedit. Sinyal yang masih berjalan hanya terlihat oleh pelanggan.
      </p>
      <div className="mt-6 rounded-xl border border-[var(--ha-line-strong)] bg-[var(--ha-panel-2)] p-5 text-[13px] leading-6 text-[var(--ha-muted)]">
        <b className="text-[var(--ha-ink)]">Engine aktif: Trend Harian (sejak 3 Des 2026).</b> Masuk saat close harian menembus high/low 20 hari, stop awal 2× ATR, exit trailing saat close harian berbalik melewati low/high 10 hari. Di uji 2021–2026: win rate 32%, rata-rata menang +1,9R vs kalah −0,8R, dan rentetan kalah terpanjang 20 trade. Engine sebelumnya (Alpha v1) dihentikan karena rugi; hasilnya tetap ada di arsip di bawah.
      </div>

      {rows === null ? <p className="mt-8 rounded-xl border border-dashed border-[var(--ha-line-strong)] p-6 text-center text-[13px] text-[var(--ha-muted)]">Data track record sedang tidak bisa dimuat. Coba lagi sebentar lagi.</p> : <>
        {small && <p className="mt-6 rounded-lg border border-[var(--ha-warn)]/40 px-4 py-3 text-[13px] leading-6 text-[var(--ha-warn)]">
          Baru {s.closed} sinyal Trend Harian selesai. Di bawah {MIN_SIGNALS_FOR_STATS} sinyal, win rate dan hasil bersih belum bermakna secara statistik: beberapa trade saja bisa membalik angkanya.
        </p>}
        <Stats rows={rows}/>
        <div className="mt-5"><EquityCurve rows={rows}/></div>
        <SignalTable rows={rows}/>
        <p className="mt-4 text-[11px] leading-5 text-[var(--ha-faint)]">R = kelipatan jarak stop awal. Hasil sebelum biaya exchange (~0,1% bolak-balik), funding dan slippage. Hasil masa lalu tidak menjamin hasil di masa depan.</p>

        {archive.length > 0 && <details className="mt-10 rounded-xl border border-[var(--ha-line)] p-5">
          <summary className="cursor-pointer text-[15px] font-semibold">Arsip: Alpha v1 (sinyal 1 jam, dihentikan 3 Des 2026) · {archive.length} sinyal · {fmtR(summarize(archive).netR)}</summary>
          <p className="mt-3 text-[13px] leading-6 text-[var(--ha-muted)]">Engine ini dihentikan karena rugi setelah biaya, baik di uji historis maupun live. Semua sinyalnya tetap ditampilkan apa adanya.</p>
          <Stats rows={archive}/>
          <SignalTable rows={archive}/>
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
