import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BellRing, BookOpen, Check, LineChart, Radar, Send, ShieldCheck } from "lucide-react";
import { getUniverse } from "@/lib/market-data/bybit-universe";
import { compactUsd, formatPrice, marketPulse, type MarketPulse, type RadarRow } from "@/lib/trading/v2/market-pulse";
import { PLANS, TRIAL_DAYS, formatIdr } from "@/lib/billing/plans";
import { MIN_SIGNALS_FOR_STATS, getClosedSignals, getTrackRecord } from "@/lib/track-record";
import { isLiveEngine } from "@/lib/trading/v2/signal-feed";
import { JOURNEY, journey } from "@/lib/trading/v2/stake";
import { SiteFooter, SiteHeader } from "@/components/site-footer";

export const metadata: Metadata = {
  title: { absolute: "Hidden Alpha — Terminal pasar crypto futures untuk trader Indonesia" },
  description: "Radar live ratusan pasar crypto futures, chart dan analisis per pair, kalkulator risiko, jurnal, sinyal dengan track record publik dan alert Telegram. Coba gratis 7 hari.",
};
export const revalidate = 60;

const features = [
  { icon: Radar, title: "Radar pasar live", body: "Ratusan pasar crypto futures dalam satu layar: heatmap, pair yang paling bergerak, funding ekstrem dan open interest. Diperbarui tiap 20 detik." },
  { icon: LineChart, title: "Terminal untuk pair apa pun", body: "Buka chart TradingView dan analisis multi-timeframe untuk koin mana saja, dari BTC sampai koin baru. Cari dengan ⌘K." },
  { icon: ShieldCheck, title: "Kalkulator risiko & discipline check", body: "Hitung ukuran posisi dari modal dan % risiko, lalu dapat peringatan sebelum rencana trade melanggar aturanmu sendiri." },
  { icon: BellRing, title: "Sinyal setiap hari, track record publik", body: "Tiga kategori: Intraday 15m, Swing 4 Jam dan Trend Harian, lengkap dengan entry, stop dan target atau exit trailing. Setiap hasil dicatat apa adanya, menang atau kalah." },
  { icon: Send, title: "Alert ke Telegram", body: process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME?.trim()
    ? "Sinyal baru dan hasil TP/SL langsung masuk ke Telegram, walaupun terminal tidak dibuka."
    : "Notifikasi desktop saat terminal terbuka. Alert Telegram belum diaktifkan." },
  { icon: BookOpen, title: "Jurnal & portofolio", body: "Catat setiap trade dengan rencana dan hasilnya. Lihat win rate, rata-rata R, eksposur dan drawdown." },
];

const faqs = [
  { q: "Apakah sinyalnya dijamin profit?", a: "Tidak. Sinyal dihasilkan dari aturan teknikal yang tetap, bukan ramalan. Semua hasil live, menang maupun kalah, bisa dicek di halaman Track Record. Pakai sebagai salah satu bahan pertimbangan, pakai ukuran posisi kecil, dan siap menghadapi rentetan kalah." },
  { q: "Apakah Hidden Alpha trading untuk saya atau memegang dana saya?", a: "Tidak. Hidden Alpha tidak terhubung ke saldo exchange kamu dan tidak menaruh order. Kamu sendiri yang memutuskan apakah dan bagaimana mengambil setiap trade." },
  { q: "Apa yang terjadi setelah trial 7 hari?", a: "Akses berhenti sampai kamu memilih paket. Tidak ada kartu yang tersimpan dan tidak ada perpanjangan otomatis, jadi kamu tidak pernah ditagih tanpa membayar invoice sendiri." },
  { q: "Bagaimana cara bayar?", a: "Lewat Xendit: QRIS, virtual account bank, e-wallet dan kartu. Bayar lebih awal menambah masa aktif di atas sisa yang ada." },
  { q: "Market apa saja yang dicakup?", a: "Radar dan Terminal mencakup ratusan pasar crypto futures USDT yang aktif, termasuk koin baru. Sinyal otomatis memantau pair besar dalam tiga kategori: Intraday (setiap 15 menit), Swing 4 Jam dan Trend Harian. Terminal juga menampilkan XAUUSD dan pair forex utama." },
  { q: "Ada program referral?", a: "Ada. Teman yang daftar lewat link kamu dapat trial 14 hari, dan kamu dapat 30 hari gratis saat dia pertama kali membayar." },
];

async function liveMarket(): Promise<{ pulse: MarketPulse; top: RadarRow[]; at: number } | null> {
  try { const u = await getUniverse(); return { pulse: marketPulse(u.rows), top: u.rows.slice(0, 12), at: u.fetchedAt }; }
  catch { return null; }
}

function heat(change: number) {
  const m = Math.min(1, Math.abs(change) / 8);
  if (Math.abs(change) < 0.05) return "hsl(205 30% 14%)";
  return change > 0 ? `hsl(152 ${45 + 25 * m}% ${13 + 17 * m}%)` : `hsl(355 ${45 + 30 * m}% ${14 + 18 * m}%)`;
}

/** Real product preview: the live market pulse and the 12 most traded pairs, rendered on the server. */
function MarketPreview({ live }: { live: Awaited<ReturnType<typeof liveMarket>> }) {
  if (!live) return null;
  const { pulse, top, at } = live;
  const up = pulse.pairs ? (pulse.advancing / pulse.pairs) * 100 : 0, down = pulse.pairs ? (pulse.declining / pulse.pairs) * 100 : 0;
  return <div className="relative">
    <div aria-hidden className="absolute -inset-6 rounded-[28px] bg-[radial-gradient(closest-side,rgba(34,200,245,.18),transparent)] blur-2xl"/>
    <div className="relative overflow-hidden rounded-2xl border border-[var(--ha-line-strong)] bg-[var(--ha-surface)] shadow-[0_40px_120px_-40px_rgba(0,0,0,.9)]">
      <div className="flex items-center gap-2 border-b border-[var(--ha-line)] px-4 py-2.5">
        <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]/70"/><span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]/70"/><span className="h-2.5 w-2.5 rounded-full bg-[#28c840]/70"/>
        <span className="ml-2 text-[11px] text-[var(--ha-faint)]">Radar Pasar</span>
        <span className="ml-auto flex items-center gap-1.5 text-[11px] text-[var(--ha-faint)]"><span className="ha-live-dot"/>Live · {new Date(at).toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" })} WIB</span>
      </div>
      <div className="p-4">
        <div className="flex items-baseline justify-between gap-3">
          <div className="text-[15px] font-semibold">{pulse.headline}</div>
          <div className="text-[12px] tabular-nums text-[var(--ha-muted)]">{pulse.pairs} pasar · {compactUsd(pulse.turnover24h)}</div>
        </div>
        <div className="mt-2.5 flex h-1.5 overflow-hidden rounded-full bg-[var(--ha-raised)]">
          <div style={{ width: `${up}%` }} className="bg-[var(--ha-bull)]"/><div style={{ width: `${100 - up - down}%` }}/><div style={{ width: `${down}%` }} className="bg-[var(--ha-bear)]"/>
        </div>
        <div className="mt-1.5 flex justify-between text-[11px] tabular-nums"><span className="text-[var(--ha-bull)]">{pulse.advancing} naik</span><span className="text-[var(--ha-bear)]">{pulse.declining} turun</span></div>
        <div className="mt-4 grid grid-cols-4 gap-1.5">
          {top.map(r => <div key={r.symbol} style={{ background: heat(r.change24h) }} className="rounded-lg px-2 py-2.5 text-center">
            <div className="text-[12px] font-semibold text-white">{r.base}</div>
            <div className="text-[11px] tabular-nums text-white/80">{r.change24h > 0 ? "+" : ""}{r.change24h.toFixed(2)}%</div>
            <div className="mt-0.5 text-[10px] tabular-nums text-white/50">{formatPrice(r.price)}</div>
          </div>)}
        </div>
      </div>
    </div>
  </div>;
}

export default async function LandingPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const { deleted } = await searchParams;
  const [record, live, closedRows] = await Promise.all([getTrackRecord(), liveMarket(), getClosedSignals(500)]);
  const trip = journey((closedRows ?? []).filter(r => isLiveEngine(r.engine ?? "alpha-v1"))
    .map(r => ({ id: r.id, resultR: r.result_r === null ? null : Number(r.result_r), filledAt: r.signal_at, closedAt: r.closed_at })));
  const enough = Boolean(record && record.closed >= MIN_SIGNALS_FOR_STATS);
  const winRate = record && record.closed > 0 ? Math.round((record.wins / record.closed) * 100) : null;
  const sinceLabel = record?.since ? new Date(record.since).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : null;

  return <div className="min-h-screen bg-[var(--ha-bg)] text-[var(--ha-ink)]">
    <SiteHeader/>

    {deleted && <p role="status" className="mx-auto mt-4 max-w-4xl rounded-lg border border-[var(--ha-line-strong)] px-4 py-3 text-center text-[13px] text-[var(--ha-muted)]">Akun kamu sudah dihapus. Terima kasih sudah mencoba Hidden Alpha.</p>}

    <section className="relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-0 [background-image:radial-gradient(900px_460px_at_30%_-15%,rgba(34,200,245,.14),transparent)]"/>
      <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 pb-20 pt-16 lg:grid-cols-[1.05fr_1fr] lg:pt-24">
        <div>
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-[var(--ha-line-strong)] px-3 py-1 text-[12px] font-medium text-[var(--ha-muted)]">
            <span className="ha-live-dot"/>{live ? `${live.pulse.pairs} pasar crypto futures dipantau live` : "Terminal pasar crypto futures"}
          </p>
          <h1 className="text-[40px] font-semibold leading-[1.05] tracking-[-0.03em] sm:text-[56px]">
            Seluruh pasar,<br/>satu layar.<br/><span className="text-[var(--ha-cyan)]">Trade dengan rencana.</span>
          </h1>
          <p className="mt-6 max-w-xl text-[17px] leading-8 text-[var(--ha-muted)]">
            Radar live untuk ratusan pasar crypto futures, chart dan analisis untuk pair apa pun, kalkulator risiko dan jurnal. Semuanya dalam bahasa Indonesia, tanpa janji profit.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/signup" className="ha-btn-primary px-6 py-3 text-[15px]">Coba gratis {TRIAL_DAYS} hari <ArrowRight size={16}/></Link>
            <Link href="/track-record" className="ha-btn-ghost px-5 py-3 text-[15px]">Lihat track record</Link>
          </div>
          <p className="mt-3 text-[13px] text-[var(--ha-faint)]">Tanpa kartu. Akses penuh selama trial.</p>
        </div>
        <MarketPreview live={live}/>
      </div>
    </section>

    <section id="track-record" className="mx-auto max-w-5xl scroll-mt-20 px-5 pb-16">
      <div className="ha-panel p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-bold">Track record live</h2>
            <p className="mt-1 text-[13px] text-[var(--ha-muted)]">Intraday, Swing 4 Jam dan Trend Harian. Setiap sinyal dilacak otomatis sampai posisi tutup.</p>
          </div>
          <Link href="/track-record" className="text-[13px] font-semibold text-[var(--ha-cyan)] hover:underline">Lihat semua sinyal →</Link>
        </div>
        {record && enough ? <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Sinyal selesai", String(record.closed)],
            ["Win rate", winRate === null ? "—" : `${winRate}%`],
            [`Journey $${JOURNEY.start / 1000}rb`, "$" + Math.round(trip.equity).toLocaleString("en-US")],
            ["Sedang berjalan", String(record.active)],
          ].map(([k, v]) => <div key={k} className="rounded-xl border border-[var(--ha-line)] p-4">
            <div className="text-[11px] uppercase tracking-wider text-[var(--ha-faint)]">{k}</div>
            <div className={"mt-1 text-[24px] font-bold tabular-nums " + (k.startsWith("Journey") && trip.pnl > 0 ? "text-[var(--ha-bull)] [text-shadow:0_0_20px_rgba(31,196,127,.45)]" : "")}>{v}</div>
          </div>)}
        </div> : <div className="mt-5 rounded-xl border border-dashed border-[var(--ha-line-strong)] p-5 text-center">
          <p className="text-[14px] font-semibold">Engine baru berjalan{sinceLabel ? ` sejak ${sinceLabel}` : ""} · {record?.closed ?? 0} sinyal selesai.</p>
          <p className="mx-auto mt-1 max-w-xl text-[12px] leading-5 text-[var(--ha-muted)]">Ringkasan win rate muncul di sini setelah {MIN_SIGNALS_FOR_STATS} sinyal. Setiap sinyal yang sudah selesai bisa kamu cek satu per satu.</p>
          <Link href="/track-record" className="mt-3 inline-block text-[13px] font-semibold text-[var(--ha-cyan)] hover:underline">Cek sinyal yang sudah selesai →</Link>
        </div>}
        <p className="mt-4 text-[11px] leading-5 text-[var(--ha-faint)]">Hasil dalam dolar: simulasi modal $10.000 dengan risiko 1% per sinyal, sebelum biaya exchange. Hasil sebelumnya tidak menjamin hasil berikutnya.</p>
      </div>
    </section>

    <section className="mx-auto max-w-6xl px-5 pb-20">
      <h2 className="mb-2 text-center text-[30px] font-semibold tracking-[-0.02em]">Semua yang dibutuhkan trader disiplin</h2>
      <p className="mb-10 text-center text-[15px] text-[var(--ha-muted)]">Satu langganan, semua alat.</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {features.map(f => <div key={f.title} className="ha-panel p-5">
          <f.icon size={20} className="text-[var(--ha-cyan)]"/>
          <h3 className="mt-3 text-[15px] font-semibold">{f.title}</h3>
          <p className="mt-1.5 text-[13px] leading-6 text-[var(--ha-muted)]">{f.body}</p>
        </div>)}
      </div>
    </section>

    <section id="harga" className="mx-auto max-w-4xl scroll-mt-20 px-5 pb-20">
      <h2 className="mb-2 text-center text-[26px] font-bold tracking-tight">Harga sederhana</h2>
      <p className="mb-10 text-center text-[14px] text-[var(--ha-muted)]">Mulai dengan {TRIAL_DAYS} hari gratis. Pilih paket hanya kalau memang membantu.</p>
      <div className="grid gap-4 md:grid-cols-2">
        {(["monthly", "yearly"] as const).map(id => {
          const p = PLANS[id];
          return <div key={id} className={"ha-panel relative p-6 " + (id === "yearly" ? "shadow-[0_0_0_1px_rgba(34,200,245,.3)]" : "")}>
            {id === "yearly" && <span className="absolute right-5 top-5 rounded-full bg-[var(--ha-cyan-soft)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--ha-cyan)]">Paling hemat</span>}
            <div className="text-[14px] font-semibold text-[var(--ha-muted)]">{p.name}</div>
            <div className="mt-2 text-[34px] font-bold tabular-nums">{formatIdr(p.priceIdr)}<span className="text-[14px] font-medium text-[var(--ha-faint)]">/{id === "yearly" ? "tahun" : "bulan"}</span></div>
            <div className="mt-1 text-[12px] text-[var(--ha-faint)]">{id === "yearly" ? `Gratis 2 bulan · ${formatIdr(Math.round(p.priceIdr / 12))}/bulan` : "Bayar per bulan, tanpa perpanjangan otomatis"}</div>
            <ul className="mt-5 space-y-2 text-[13px] text-[var(--ha-muted)]">
              {["Radar live ratusan pasar crypto", "Terminal & analisis untuk pair apa pun", "Sinyal + alert Telegram", "Kalkulator risiko, jurnal dan portofolio"].map(x =>
                <li key={x} className="flex gap-2"><Check size={15} className="mt-0.5 shrink-0 text-[var(--ha-bull)]"/>{x}</li>)}
            </ul>
            <Link href="/signup" className={(id === "yearly" ? "ha-btn-primary" : "ha-btn-ghost") + " mt-6 w-full justify-center py-3"}>Coba gratis dulu</Link>
          </div>;
        })}
      </div>
    </section>

    <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-5 pb-20">
      <h2 className="mb-8 text-center text-[26px] font-bold tracking-tight">Pertanyaan</h2>
      <div className="space-y-3">
        {faqs.map(f => <details key={f.q} className="ha-panel group p-5">
          <summary className="cursor-pointer list-none text-[14px] font-semibold marker:hidden">{f.q}</summary>
          <p className="mt-3 text-[13px] leading-6 text-[var(--ha-muted)]">{f.a}</p>
        </details>)}
      </div>
    </section>

    <section className="mx-auto max-w-4xl px-5 pb-20 text-center">
      <div className="ha-panel p-10">
        <h2 className="text-[24px] font-bold tracking-tight">Trade berikutnya layak punya rencana.</h2>
        <Link href="/signup" className="ha-btn-primary mt-6 px-6 py-3 text-[15px]">Mulai trial {TRIAL_DAYS} hari <ArrowRight size={16}/></Link>
      </div>
    </section>

    <SiteFooter/>
  </div>;
}
