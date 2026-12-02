import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BellRing, BookOpen, Check, LineChart, Radar, Send, ShieldCheck } from "lucide-react";
import { PLANS, TRIAL_DAYS, formatIdr } from "@/lib/billing/plans";
import { MIN_SIGNALS_FOR_STATS, getTrackRecord } from "@/lib/track-record";
import { SiteFooter, SiteHeader } from "@/components/site-footer";

export const metadata: Metadata = {
  title: { absolute: "Hidden Alpha — Terminal trading kripto dengan sinyal berbasis aturan" },
  description: "Sinyal crypto futures dengan entry, take profit, stop loss dan leverage, plus risk manager, jurnal dan analitik portofolio. Coba gratis 7 hari.",
};
export const revalidate = 300;

const features = [
  { icon: BellRing, title: "Feed sinyal live", body: "Scanner memeriksa 12 pair perpetual utama setiap 5 menit. Setiap sinyal lengkap dengan entry, dua take profit, stop loss, leverage maksimal, dan batas valid ±1 jam. Kamu yang memutuskan dan mengeksekusi di exchange sendiri." },
  { icon: Send, title: "Alert ke Telegram", body: "Sinyal baru dan hasil TP/SL langsung masuk ke Telegram kamu, walaupun terminal tidak dibuka." },
  { icon: ShieldCheck, title: "Risk manager & discipline check", body: "Hitung ukuran posisi dari modal dan % risiko, lalu dapat peringatan sebelum rencana trade melanggar aturanmu sendiri." },
  { icon: LineChart, title: "Terminal multi-timeframe", body: "Chart TradingView, level kunci, konteks tren lintas timeframe dan watchlist dalam satu layar." },
  { icon: Radar, title: "Market scanner", body: "Urutkan market berdasarkan tren, momentum dan volume dari candle yang sudah tutup, jadi tidak repaint." },
  { icon: BookOpen, title: "Jurnal & portofolio", body: "Catat setiap trade dengan rencana dan hasilnya. Lihat win rate, rata-rata R, eksposur dan drawdown." },
];

const faqs = [
  { q: "Apakah sinyalnya dijamin profit?", a: "Tidak. Sinyal dihasilkan dari aturan teknikal yang tetap, bukan ramalan. Semua hasil live, menang maupun kalah, bisa dicek di halaman Track Record. Pakai sebagai salah satu bahan pertimbangan, pakai ukuran posisi kecil, dan siap menghadapi rentetan kalah." },
  { q: "Apakah Hidden Alpha trading untuk saya atau memegang dana saya?", a: "Tidak. Hidden Alpha tidak terhubung ke saldo exchange kamu dan tidak menaruh order. Kamu sendiri yang memutuskan apakah dan bagaimana mengambil setiap trade." },
  { q: "Apa yang terjadi setelah trial 7 hari?", a: "Akses berhenti sampai kamu memilih paket. Tidak ada kartu yang tersimpan dan tidak ada perpanjangan otomatis, jadi kamu tidak pernah ditagih tanpa membayar invoice sendiri." },
  { q: "Bagaimana cara bayar?", a: "Lewat Xendit: QRIS, virtual account bank, e-wallet dan kartu. Bayar lebih awal menambah masa aktif di atas sisa yang ada." },
  { q: "Market apa saja yang dicakup?", a: "Sinyal mencakup 12 USDT perpetual di Bybit (BTC, ETH, SOL dan lainnya). Terminal juga menampilkan XAUUSD dan pair forex utama untuk analisis." },
  { q: "Ada program referral?", a: "Ada. Teman yang daftar lewat link kamu dapat trial 14 hari, dan kamu dapat 30 hari gratis saat dia pertama kali membayar." },
];

export default async function LandingPage({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const { deleted } = await searchParams;
  const record = await getTrackRecord();
  const enough = Boolean(record && record.closed >= MIN_SIGNALS_FOR_STATS);
  const winRate = record && record.closed > 0 ? Math.round((record.wins / record.closed) * 100) : null;
  const sinceLabel = record?.since ? new Date(record.since).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : null;

  return <div className="min-h-screen bg-[var(--ha-bg)] text-[var(--ha-ink)]">
    <SiteHeader/>

    {deleted && <p role="status" className="mx-auto mt-4 max-w-4xl rounded-lg border border-[var(--ha-line-strong)] px-4 py-3 text-center text-[13px] text-[var(--ha-muted)]">Akun kamu sudah dihapus. Terima kasih sudah mencoba Hidden Alpha.</p>}

    <section className="relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-0 [background-image:radial-gradient(900px_460px_at_50%_-15%,rgba(34,200,245,.16),transparent)]"/>
      <div className="relative mx-auto max-w-4xl px-5 pb-16 pt-20 text-center">
        <p className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border border-[var(--ha-line-strong)] px-3 py-1 text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--ha-cyan)]">
          Crypto futures · sinyal berbasis aturan
        </p>
        <h1 className="text-[38px] font-bold leading-[1.1] tracking-tight sm:text-[54px]">
          Trading pakai rencana,<br/><span className="text-[var(--ha-cyan)]">bukan perasaan.</span>
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-[16px] leading-7 text-[var(--ha-muted)]">
          Hidden Alpha memberi sinyal dengan entry, take profit, stop loss dan leverage yang jelas, lalu mengecek setiap trade terhadap aturan risikomu sendiri sebelum kamu masuk.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link href="/signup" className="ha-btn-primary px-6 py-3 text-[15px]">Coba gratis {TRIAL_DAYS} hari <ArrowRight size={16}/></Link>
          <Link href="/track-record" className="ha-btn-ghost px-5 py-3 text-[15px]">Lihat hasil live</Link>
        </div>
        <p className="mt-3 text-[12px] text-[var(--ha-faint)]">Tanpa kartu. Akses penuh selama trial.</p>
      </div>
    </section>

    <section id="track-record" className="mx-auto max-w-5xl scroll-mt-20 px-5 pb-16">
      <div className="ha-panel p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-bold">Track record live</h2>
            <p className="mt-1 text-[13px] text-[var(--ha-muted)]">Setiap sinyal dari scanner dilacak sampai kena take profit atau stop loss. Tidak ada yang dihapus.</p>
          </div>
          <Link href="/track-record" className="text-[13px] font-semibold text-[var(--ha-cyan)] hover:underline">Lihat semua sinyal →</Link>
        </div>
        {record && enough ? <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Sinyal selesai", String(record.closed)],
            ["Win rate", winRate === null ? "—" : `${winRate}%`],
            ["Hasil bersih", `${record.net_r >= 0 ? "+" : ""}${record.net_r.toFixed(1)}R`],
            ["Sedang berjalan", String(record.active)],
          ].map(([k, v]) => <div key={k} className="rounded-xl border border-[var(--ha-line)] p-4">
            <div className="text-[11px] uppercase tracking-wider text-[var(--ha-faint)]">{k}</div>
            <div className={"mt-1 text-[24px] font-bold tabular-nums " + (k === "Hasil bersih" ? (record.net_r >= 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]") : "")}>{v}</div>
          </div>)}
        </div> : <div className="mt-5 rounded-xl border border-dashed border-[var(--ha-line-strong)] p-5 text-center">
          <p className="text-[14px] font-semibold">Sedang mengumpulkan data: {record?.closed ?? 0} dari {MIN_SIGNALS_FOR_STATS} sinyal selesai{sinceLabel ? ` sejak ${sinceLabel}` : ""}.</p>
          <p className="mx-auto mt-1 max-w-xl text-[12px] leading-5 text-[var(--ha-muted)]">Win rate baru ditampilkan setelah {MIN_SIGNALS_FOR_STATS} sinyal, karena angka dari sampel kecil menyesatkan. Setiap sinyal yang sudah selesai, menang maupun kalah, tetap bisa kamu cek satu per satu.</p>
          <Link href="/track-record" className="mt-3 inline-block text-[13px] font-semibold text-[var(--ha-cyan)] hover:underline">Cek sinyal yang sudah selesai →</Link>
        </div>}
        <p className="mt-4 text-[11px] leading-5 text-[var(--ha-faint)]">R = kelipatan risiko yang ditentukan stop loss tiap sinyal, sebelum biaya exchange dan slippage. Hasil masa lalu tidak menjamin hasil di masa depan.</p>
      </div>
    </section>

    <section className="mx-auto max-w-6xl px-5 pb-20">
      <h2 className="mb-2 text-center text-[26px] font-bold tracking-tight">Semua yang dibutuhkan trader disiplin</h2>
      <p className="mb-10 text-center text-[14px] text-[var(--ha-muted)]">Satu langganan, semua tools.</p>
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
              {["Feed sinyal live + alert Telegram", "Terminal, scanner dan analisis multi-timeframe", "Risk manager dengan discipline check", "Jurnal dan analitik portofolio"].map(x =>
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
