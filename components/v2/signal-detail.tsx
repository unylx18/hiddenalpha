"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, Calculator, CandlestickChart, CircleDot, Clock3, Loader2, Share2, Target } from "lucide-react";
import { formatR } from "@/lib/trading/v2/closed-trade";
import { ENGINES, sizeLabel, stopDistancePct, type FeedSignal } from "@/lib/trading/v2/signal-feed";
import { cancelReasonLabel, pendingValidityText } from "@/lib/trading/v2/pending-validity";
import { liveStop, markR, stopPhaseLabel } from "@/lib/trading/v2/signal-row";
import { formatUsd, journey } from "@/lib/trading/v2/stake";
import CoinIcon from "./coin-icon";
import SignalChart from "./signal-chart";
import { ProgressMeter, useLivePrices } from "./signal-progress";
import { formatPrice, useSignalFeed } from "./use-signal-feed";

const when = (iso: string | null) => iso
  ? new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) + " WIB"
  : "—";
const termTf = (tf: string) => (["15m", "4h", "1d"].includes(tf) ? tf : "1h");

function StatusPill({ s }: { s: FeedSignal }) {
  const win = (s.resultR ?? 0) > 0;
  const [label, cls] = s.status === "PENDING" ? ["Menunggu entry", "border-[rgba(245,185,66,.45)] text-[var(--ha-warn)]"]
    : s.status === "OPEN" ? ["Aktif", "border-[rgba(34,200,245,.5)] text-[var(--ha-cyan)]"]
    : s.status === "EXPIRED" ? [cancelReasonLabel(s.cancelReason), "border-[var(--ha-line-strong)] text-[var(--ha-faint)]"]
    : win ? ["Profit", "border-[rgba(31,196,127,.5)] text-[var(--ha-bull)]"] : ["Selesai", "border-[var(--ha-line-strong)] text-[var(--ha-muted)]"];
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
  const url = `/card/signal/${id}`;
  const [busy, setBusy] = useState(false);
  async function share() {
    setBusy(true);
    try {
      const blob = await (await fetch(url)).blob();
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
      <img src={url} alt={`Kartu hasil ${name}`} className="aspect-square w-full bg-[var(--ha-bg)] object-cover" loading="lazy"/>
    </a>
    <button type="button" onClick={share} disabled={busy} className="ha-btn-primary w-full justify-center">{busy ? <Loader2 size={15} className="animate-spin"/> : <Share2 size={15}/>}Bagikan kartu hasil</button>
  </div>;
}

/** Only use timestamps actually persisted by the engine; do not infer partial-fill time. */
function LifecycleTimeline({ s }: { s: FeedSignal }) {
  const events: { label: string; at: string | null; detail: string; tone?: string }[] = [
    { label: "Signal dipublikasikan", at: s.signalAt, detail: `Entry ${formatPrice(s.entry)} · SL awal ${formatPrice(s.stop)}` },
  ];
  if (s.filledAt) events.push({ label: "Entry tereksekusi", at: s.filledAt, detail: formatPrice(s.entry) });
  if (s.stopUpdatedAt && (s.stopPhase !== "initial" || liveStop(s) !== s.stop)) {
    events.push({ label: "Pembaruan SL terakhir", at: s.stopUpdatedAt, detail: `${stopPhaseLabel(s.stopPhase)} · ${formatPrice(liveStop(s))}` });
  }
  if (s.partialPrice !== null) events.push({ label: "Partial profit", at: null, detail: `${s.partialFraction === null ? "" : (s.partialFraction * 100).toLocaleString("id-ID") + "% · "}${formatPrice(s.partialPrice)} · waktu partial belum tercatat`, tone: "text-[var(--ha-bull)]" });
  if (s.status === "EXPIRED") events.push({ label: "Entry dibatalkan", at: s.closedAt, detail: cancelReasonLabel(s.cancelReason), tone: "text-[var(--ha-warn)]" });
  else if (["WIN", "LOSS", "TIMEOUT"].includes(s.status)) events.push({ label: "Posisi ditutup", at: s.closedAt, detail: `${s.exitPrice === null ? "Harga exit —" : "Exit " + formatPrice(s.exitPrice)} · ${formatR(s.resultR)}` });
  else if (s.status === "PENDING") events.push({ label: "Menunggu entry", at: null, detail: s.validUntil ? `Berlaku sampai ${when(s.validUntil)}` : "Belum terisi" });
  else if (s.status === "OPEN") events.push({ label: "Posisi berjalan", at: null, detail: "Dipantau otomatis" });
  return <section className="ha-panel p-4 md:p-5">
    <h2 className="flex items-center gap-2 text-[14px] font-semibold"><Clock3 size={15} className="text-[var(--ha-cyan)]"/>Signal lifecycle</h2>
    <p className="mt-1 text-[11px] text-[var(--ha-faint)]">Waktu WIB · berdasarkan data engine yang tersimpan</p>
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
  const feed = useSignalFeed(30_000);
  const [own, setOwn] = useState<FeedSignal | null>(null);
  const [missing, setMissing] = useState(false);
  const fromFeed = feed.items.find(x => x.id === id) ?? null;
  // Older signals are not in the feed window: fetch this one directly.
  useEffect(() => {
    if (fromFeed || feed.loading) return;
    let alive = true;
    fetch(`/api/v2/signals?id=${encodeURIComponent(id)}`, { cache: "no-store" }).then(r => r.json())
      .then(j => { if (!alive) return; const it = j?.items?.[0] as FeedSignal | undefined; if (it) setOwn(it); else setMissing(true); })
      .catch(() => { if (alive) setMissing(true); });
    return () => { alive = false; };
  }, [id, fromFeed, feed.loading]);
  const s = fromFeed ?? own;
  const prices = useLivePrices(s && (s.status === "OPEN" || s.status === "PENDING") ? [s.symbol] : []);

  if (!s) return <main className="grid min-h-[60vh] place-items-center px-4 text-center">
    {missing ? <div><p className="text-[15px] font-semibold">Sinyal tidak ditemukan.</p><Link href="/signals" className="mt-2 inline-block text-[13px] text-[var(--ha-cyan)]">← Kembali ke Sinyal</Link></div>
      : <Loader2 className="animate-spin text-[var(--ha-faint)]"/>}
  </main>;

  const e = ENGINES[s.engine];
  const long = s.side === "LONG";
  const rr = s.takeProfit !== null ? Math.abs(s.takeProfit - s.entry) / Math.abs(s.entry - s.stop) : null;
  const closed = s.status === "WIN" || s.status === "LOSS" || s.status === "TIMEOUT";
  const j = journey(feed.items);
  const usd = j.byId.get(s.id) ?? null;
  const price = prices.get(s.symbol) ?? null;

  return <main className="min-w-0">
    <header className="sticky top-14 z-30 flex items-center gap-3 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] px-4 py-3 backdrop-blur-xl lg:top-0 lg:px-6">
      <Link href="/signals" className="rounded-lg border border-[var(--ha-line)] p-2 text-[var(--ha-muted)] hover:text-[var(--ha-ink)]" aria-label="Kembali ke Sinyal"><ArrowLeft size={15}/></Link>
      <div className="min-w-0">
        <h1 className="truncate text-[16px] font-semibold tracking-tight">Detail sinyal</h1>
        <p className="text-[11px] text-[var(--ha-faint)]">{e?.name ?? s.timeframe} · dipublikasikan {when(s.signalAt)}</p>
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
            <div className="mt-0.5 text-[12px] text-[var(--ha-faint)]">{e?.name} · timeframe {s.timeframe}</div>
          </div>
          {price !== null && <div className="ml-auto text-right">
            <div className="text-[10px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">Harga sekarang</div>
            <div className="text-[22px] font-bold tabular-nums">{formatPrice(price)}</div>
          </div>}
          {s.status === "OPEN" && price !== null && markR(s, price) !== null && <div className="ml-auto text-right">
            <div className="text-[10px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">Mengambang</div>
            <div className={"text-[22px] font-bold tabular-nums " + ((markR(s, price) ?? 0) >= 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{formatR(markR(s, price))}</div>
          </div>}
          {closed && usd !== null && <div className="ml-auto text-right">
            <div className="text-[10px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">Hasil di journey</div>
            <div className={"text-[26px] font-bold tabular-nums " + (usd > 0 ? "text-[var(--ha-bull)] [text-shadow:0_0_20px_rgba(31,196,127,.45)]" : "text-[var(--ha-bear)] opacity-80")}>{formatUsd(usd)}</div>
          </div>}
        </div>

        {(s.status === "OPEN" || s.status === "PENDING") && price !== null && <div className="mt-4"><ProgressMeter s={{ ...s, stop: liveStop(s) }} price={price} large/></div>}

        <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-5">
          <Level k="Entry" v={formatPrice(s.entry)} cls="text-[var(--ha-cyan)]" hint={s.status === "PENDING" ? pendingValidityText({ side: s.side, entry: s.entry, stop: s.stop, validUntil: s.validUntil }) : s.filledAt ? `masuk ${when(s.filledAt)}` : undefined}/>
          <Level k={stopPhaseLabel(s.stopPhase)} v={formatPrice(liveStop(s))} cls="text-[var(--ha-bear)]" hint={`${s.stopUpdatedAt ? `diperbarui ${when(s.stopUpdatedAt)} · ` : ""}awal ${formatPrice(s.stop)} (${stopDistancePct(s).toLocaleString("id-ID", { maximumFractionDigits: 2 })}%)`}/>
          {s.takeProfit !== null ? <Level k="Target" v={formatPrice(s.takeProfit)} cls="text-[var(--ha-bull)]" hint={rr ? `risk:reward 1:${rr.toLocaleString("id-ID", { maximumFractionDigits: 1 })}` : undefined}/>
            : <Level k="Exit trailing" v={s.exitLevel !== null ? formatPrice(s.exitLevel) : "Trailing"} cls="text-[var(--ha-warn)]" hint="ikut bergerak saat harga jalan"/>}
          <Level k="Ukuran posisi" v={sizeLabel(s, 1)} hint="risiko 1% modal"/>
          {closed ? <Level k="Exit" v={s.exitPrice !== null ? formatPrice(s.exitPrice) : "—"} hint={when(s.closedAt)}/>
            : s.status === "EXPIRED" ? <Level k="Batal" v="Tidak tereksekusi" hint={when(s.closedAt)}/> : <Level k="Dipantau" v="24 jam" hint="otomatis sampai posisi tutup"/>}
        </div>
      </section>

      <LifecycleTimeline s={s}/>

      <section className="ha-panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[var(--ha-line)] px-4 py-2.5 text-[12px] text-[var(--ha-muted)]">
          <span className="font-semibold text-[var(--ha-ink)]">{s.symbol} · {s.timeframe}</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-[#22c8f5]"/>Entry</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 border-t-2 border-dashed border-[#f0445a]"/>Stop loss</span>
          {s.takeProfit !== null ? <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 border-t-2 border-dashed border-[#1fc47f]"/>Target</span>
            : <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 border-t-2 border-dotted border-[#f5b942]"/>Exit trailing</span>}
          <span className="ml-auto text-[var(--ha-faint)]">Waktu chart: WIB</span>
        </div>
        <SignalChart s={s}/>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        {s.reasons.length > 0 && <section className="ha-panel p-4">
          <h2 className="flex items-center gap-2 text-[14px] font-semibold"><Target size={15} className="text-[var(--ha-cyan)]"/>Kenapa sinyal ini muncul</h2>
          <ul className="mt-2 space-y-1.5 text-[13px] leading-6 text-[var(--ha-muted)]">{s.reasons.map((r, i) => <li key={i} className="flex gap-2"><CircleDot size={12} className="mt-1.5 shrink-0 text-[var(--ha-faint)]"/>{r}</li>)}</ul>
          {e && <p className="mt-3 text-[12px] text-[var(--ha-faint)]">{e.style}</p>}
        </section>}
        <section className="ha-panel flex flex-col gap-2 p-4">
          {closed && <ShareCard id={s.id} name={`${s.symbol.replace(/USDT$/, "")} ${s.side}`}/>}
          <Link href={`/terminal?symbol=${s.symbol}&tf=${termTf(s.timeframe)}`} className="ha-btn-primary justify-center"><CandlestickChart size={15}/>Buka di Terminal</Link>
          <Link href={`/risk?entry=${s.entry}&side=${s.side}&stop=${s.stop}`} className="ha-btn-ghost justify-center"><Calculator size={15}/>Hitung ukuran posisi</Link>
          <p className="mt-1 flex items-start gap-1.5 text-[11px] leading-5 text-[var(--ha-faint)]"><Clock3 size={12} className="mt-0.5 shrink-0"/>Sinyal berbasis aturan, bukan saran keuangan. Hasil dolar adalah simulasi journey $30.000 dengan risiko 1% per sinyal, sebelum biaya.</p>
        </section>
      </div>
    </div>
  </main>;
}
