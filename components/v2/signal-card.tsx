"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Calculator, Check, CircleSlash, Copy, Loader2, ShieldAlert, Zap } from "lucide-react";
import { buildSignalPlan, type PlanBias } from "@/lib/trading/v2/signal-plan";

type AlphaLike = {
  symbol: string;
  timeframe: string;
  market: { bias: PlanBias; confidence: number };
  volatility?: { value: number | null };
  keyLevels?: { referenceClose: number; r1: number | null; r2: number | null; s1: number | null; s2: number | null };
};

const fmt = (v: number) => { const d = v >= 10 ? 2 : v >= 1 ? 4 : 6; return v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }); };

function Ladder({ side, entry, stop, tp1, tp2 }: { side: "LONG" | "SHORT"; entry: number; stop: number; tp1: number; tp2: number }) {
  const hi = Math.max(tp2, stop), lo = Math.min(tp2, stop), span = hi - lo || 1;
  const pos = (v: number) => ((hi - v) / span) * 100;
  const rewardTop = Math.min(pos(tp2), pos(entry)), rewardH = Math.abs(pos(tp2) - pos(entry));
  const riskTop = Math.min(pos(stop), pos(entry)), riskH = Math.abs(pos(stop) - pos(entry));
  const marks: [string, number, string][] = [
    ["TP2 \u00b7 3R", tp2, "text-[var(--ha-bull)]"], ["TP1 \u00b7 1.5R", tp1, "text-[var(--ha-bull)]"],
    ["Entry", entry, "text-[var(--ha-ink)]"], ["Stop", stop, "text-[var(--ha-bear)]"],
  ];
  return <div className="relative my-1 h-44" aria-label={`${side} plan: entry ${fmt(entry)}, stop ${fmt(stop)}, targets ${fmt(tp1)} and ${fmt(tp2)}`} role="img">
    <div className="absolute left-[84px] top-0 h-full w-[3px] rounded-full bg-[var(--ha-line)]"/>
    <div className="absolute left-[83px] w-[5px] rounded-full bg-[var(--ha-bull)] opacity-70 shadow-[0_0_14px_rgba(31,196,127,.45)]" style={{ top: `${rewardTop}%`, height: `${rewardH}%` }}/>
    <div className="absolute left-[83px] w-[5px] rounded-full bg-[var(--ha-bear)] opacity-70 shadow-[0_0_14px_rgba(240,80,92,.45)]" style={{ top: `${riskTop}%`, height: `${riskH}%` }}/>
    {marks.map(([label, v, tone]) => <div key={label} className="absolute left-0 right-0 flex -translate-y-1/2 items-center gap-3" style={{ top: `${pos(v)}%` }}>
      <span className="w-[72px] text-right text-[10px] font-semibold uppercase tracking-wider text-[var(--ha-faint)]">{label}</span>
      <span className={"h-2.5 w-2.5 shrink-0 rounded-full border-2 border-[var(--ha-surface)] " + (label === "Entry" ? "bg-[var(--ha-ink)]" : label === "Stop" ? "bg-[var(--ha-bear)]" : "bg-[var(--ha-bull)]")}/>
      <span className="flex-1 border-t border-dashed border-[var(--ha-line)]"/>
      <span className={"text-[13px] font-semibold tabular-nums " + tone}>{fmt(v)}</span>
    </div>)}
  </div>;
}

/**
 * On-demand plan for the market on screen. Hidden Alpha never places orders:
 * the trader copies the plan and executes it on their own exchange.
 */
export default function SignalCard({ alpha, stale, crypto, loading = false, onAnalyze }: {
  alpha: AlphaLike | null; stale: boolean; crypto: boolean; loading?: boolean; onAnalyze?: () => void;
}) {
  const plan = useMemo(() => {
    if (!alpha?.keyLevels) return null;
    return buildSignalPlan({
      bias: alpha.market.bias,
      confidence: alpha.market.confidence,
      close: alpha.keyLevels.referenceClose,
      atr: alpha.volatility?.value ?? null,
      levels: alpha.keyLevels,
    });
  }, [alpha]);

  const [copied, setCopied] = useState(false);
  const signal = plan?.status === "SIGNAL" ? plan : null;
  const long = signal?.side === "LONG";

  async function copyPlan() {
    if (!signal || !alpha) return;
    const text = [
      `${signal.side} ${alpha.symbol} (${alpha.timeframe})`,
      `Entry: ${fmt(signal.entry)}`, `Stop loss: ${fmt(signal.stop)}`,
      `TP1: ${fmt(signal.tp1)}`, `TP2: ${fmt(signal.tp2)}`,
      `Valid sampai candle berikutnya tutup. Hidden Alpha, bukan saran keuangan.`,
    ].join("\n");
    try { await navigator.clipboard.writeText(text); setCopied(true); window.setTimeout(() => setCopied(false), 1800); } catch { /* clipboard blocked */ }
  }

  return <section aria-labelledby="signal-heading" className="ha-panel p-4">
    <div className="flex items-center justify-between gap-2">
      <h2 id="signal-heading" className="text-[13px] font-bold tracking-wide text-[var(--ha-ink)]">Trade signal</h2>
    </div>

    {!alpha && <div className="mt-4 rounded-lg border border-dashed border-[var(--ha-line-strong)] p-4 text-center">
      <p className="text-[12px] leading-5 text-[var(--ha-muted)]">Scan this market with the Alpha Engine. You get a side, entry, stop and two targets, or an honest <b className="text-[var(--ha-ink)]">No trade</b>.</p>
      {onAnalyze && <button type="button" onClick={onAnalyze} disabled={loading} className="ha-btn-primary mt-3 w-full justify-center disabled:opacity-50">
        {loading ? <Loader2 size={15} className="animate-spin"/> : <Zap size={15}/>} {loading ? "Scanning\u2026" : "Generate signal"}
      </button>}
    </div>}

    {plan?.status === "NO_TRADE" && <div className="mt-3 flex items-start gap-2 text-[12px] text-[var(--ha-muted)]">
      <CircleSlash size={16} className="mt-0.5 shrink-0"/><div><div className="font-bold text-[var(--ha-ink)]">No trade</div>{plan.reason}</div>
    </div>}

    {signal && <>
      <div className={"mt-3 flex items-center gap-3 rounded-lg border p-3 " + (long ? "border-[var(--ha-bull-line)] bg-[var(--ha-bull-soft)]" : "border-[var(--ha-bear-line)] bg-[var(--ha-bear-soft)]")}>
        {long ? <ArrowUpRight className="text-[var(--ha-bull)]" size={26}/> : <ArrowDownRight className="text-[var(--ha-bear)]" size={26}/>}
        <div className="min-w-0 flex-1">
          <div className={"text-[20px] font-extrabold leading-none " + (long ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{signal.side}</div>
          <div className="mt-1 text-[11px] text-[var(--ha-muted)]">{alpha?.symbol} · {alpha?.timeframe} · confidence {Math.round(signal.confidence)}%</div>
        </div>
        {stale && <span className="text-[10px] font-semibold text-[var(--ha-warn)]">STALE</span>}
      </div>
      <div className="mt-4"><Ladder side={signal.side} entry={signal.entry} stop={signal.stop} tp1={signal.tp1} tp2={signal.tp2}/></div>
      <div className="mt-3 grid grid-cols-3 divide-x divide-[var(--ha-line)] rounded-lg border border-[var(--ha-line)] text-center">
        {([["Reward:Risk", "1 : 3"], ["Stop", `${signal.stopAtr.toFixed(2)} ATR`], ["Basis", signal.stopSource === "structure" ? "Swing" : "ATR"]] as const).map(([k, v]) =>
          <div key={k} className="px-2 py-2"><div className="text-[10px] uppercase tracking-wider text-[var(--ha-faint)]">{k}</div><div className="mt-0.5 text-[13px] font-semibold tabular-nums">{v}</div></div>)}
      </div>
      {signal.warnings.map(w => <p key={w} className="mt-2 flex items-start gap-1.5 text-[11px] text-[var(--ha-warn)]"><ShieldAlert size={13} className="mt-0.5 shrink-0"/>{w}</p>)}

      <p className="mt-3 rounded-lg border border-[var(--ha-warn)]/30 bg-[var(--ha-warn)]/5 px-3 py-2 text-[11px] leading-5 text-[var(--ha-warn)]">
        Rencana dari candle tertutup terakhir dan valid sampai candle berikutnya tutup. Kalau harga sudah jauh dari entry, lewati atau tekan Generate lagi.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={copyPlan} className="ha-btn-primary justify-center">
          {copied ? <Check size={15}/> : <Copy size={15}/>} {copied ? "Tersalin" : "Salin rencana"}
        </button>
        <Link href="/risk" className="ha-btn-ghost justify-center"><Calculator size={15}/> Hitung ukuran</Link>
      </div>
      {!crypto && <p className="mt-2 text-[11px] text-[var(--ha-muted)]">Analisis forex dan emas bersifat informasi; sinyal otomatis hanya untuk crypto perpetual.</p>}
    </>}
    <p className="mt-3 border-t border-[var(--ha-line)] pt-2 text-[10px] leading-4 text-[var(--ha-faint)]">Rencana berbasis aturan dari candle tertutup. Hidden Alpha tidak menaruh order; kamu yang memutuskan dan mengeksekusi di exchange sendiri. Bukan saran keuangan.</p>
  </section>;
}
