"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDownRight, ArrowUpRight, CircleSlash, Loader2, ShieldAlert, Zap } from "lucide-react";
import { buildSignalPlan, type PlanBias } from "@/lib/trading/v2/signal-plan";

type AlphaLike = {
  symbol: string;
  timeframe: string;
  market: { bias: PlanBias; confidence: number };
  volatility?: { value: number | null };
  keyLevels?: { referenceClose: number; r1: number | null; r2: number | null; s1: number | null; s2: number | null };
};

type ExecStatus = { configured: boolean; environment: "testnet" | "mainnet"; maxRiskUsd: number };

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

  const [status, setStatus] = useState<ExecStatus | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [riskUsd, setRiskUsd] = useState("10");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/v2/execution/status", { cache: "no-store" })
      .then(r => r.json()).then(j => { if (live) setStatus(j); }).catch(() => {});
    return () => { live = false; };
  }, []);

  const signal = plan?.status === "SIGNAL" ? plan : null;
  const long = signal?.side === "LONG";
  const risk = Number(riskUsd);
  const qty = signal && risk > 0 ? risk / signal.riskPerUnit : 0;
  const canExecute = Boolean(signal && crypto && !stale && status?.configured);

  async function execute() {
    if (!signal || !alpha) return;
    setSending(true); setResult(null);
    try {
      const res = await fetch("/api/v2/execution/order", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol: alpha.symbol, side: signal.side, riskUsd: risk, stop: signal.stop, takeProfit: signal.tp1 }),
      });
      const j = await res.json().catch(() => ({}));
      setResult(res.ok && j.success
        ? { ok: true, text: `Order sent (${j.environment}): ${j.side} ${j.qty} ${j.symbol}, SL ${j.stopLoss}, TP ${j.takeProfit}.` }
        : { ok: false, text: j.error ?? `Request failed (${res.status}).` });
      if (res.ok && j.success) setConfirming(false);
    } catch {
      setResult({ ok: false, text: "Network error. Nothing was confirmed." });
    } finally { setSending(false); }
  }

  return <section aria-labelledby="signal-heading" className="ha-panel p-4">
    <div className="flex items-center justify-between gap-2">
      <h2 id="signal-heading" className="text-[13px] font-bold tracking-wide text-[var(--ha-ink)]">Trade signal</h2>
      {status && <span className={"rounded-full px-2 py-0.5 text-[10px] font-semibold " +
        (status.environment === "mainnet" ? "bg-[var(--ha-bear-soft)] text-[var(--ha-bear)]" : "bg-[var(--ha-cyan-soft)] text-[var(--ha-cyan)]")}>
        {status.environment === "mainnet" ? "LIVE" : "TESTNET"}</span>}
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

      {!confirming ? <button type="button" disabled={!canExecute} onClick={() => { setConfirming(true); setResult(null); }}
        className="ha-btn-primary mt-4 w-full justify-center disabled:cursor-not-allowed disabled:opacity-40">
        <Zap size={15}/> Execute {signal.side} on {status?.environment ?? "testnet"}
      </button> : <div className="mt-4 space-y-3 rounded-lg border border-[var(--ha-line-strong)] p-3">
        <label className="flex items-center justify-between gap-3 text-[12px]">
          <span className="text-[var(--ha-muted)]">Risk if stopped (USD)</span>
          <input inputMode="decimal" value={riskUsd} onChange={e => setRiskUsd(e.target.value)}
            className="w-24 rounded-md border border-[var(--ha-line-strong)] bg-[var(--ha-bg)] px-2 py-1.5 text-right text-[var(--ha-ink)] outline-none focus:border-[var(--ha-cyan)]"/>
        </label>
        <p className="text-[11px] leading-5 text-[var(--ha-muted)]">
          Market {long ? "buy" : "sell"} ≈ {qty > 0 ? qty.toPrecision(4) : "—"} {alpha?.symbol.replace("USDT", "")} with stop {fmt(signal.stop)} and take-profit {fmt(signal.tp1)}.
          Final size is recalculated on the server from the live mark price and rounded down. Server cap: ${status?.maxRiskUsd ?? "—"} risk.
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={() => setConfirming(false)} className="ha-btn-ghost flex-1 justify-center">Cancel</button>
          <button type="button" onClick={execute} disabled={sending || !(risk > 0)} className="ha-btn-primary flex-1 justify-center disabled:opacity-40">
            {sending ? <Loader2 size={15} className="animate-spin"/> : <Zap size={15}/>} Confirm order
          </button>
        </div>
      </div>}

      {!crypto && <p className="mt-2 text-[11px] text-[var(--ha-muted)]">Execution is available for Bybit crypto perpetuals only.</p>}
      {crypto && status && !status.configured && <p className="mt-2 text-[11px] text-[var(--ha-muted)]">Execution is locked: add <code>BYBIT_API_KEY</code> and <code>BYBIT_API_SECRET</code> (testnet, no withdrawal permission) on the server.</p>}
      {result && <p role="status" className={"mt-2 text-[11px] " + (result.ok ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{result.text}</p>}
    </>}
    <p className="mt-3 border-t border-[var(--ha-line)] pt-2 text-[10px] leading-4 text-[var(--ha-faint)]">Rule-based plan from closed candles. Not financial advice; you decide and confirm every order.</p>
  </section>;
}
