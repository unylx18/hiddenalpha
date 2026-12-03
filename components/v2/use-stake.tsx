"use client";

import { useEffect, useState } from "react";
import { Wallet } from "lucide-react";
import { DEFAULT_STAKE, RISK_OPTIONS, STAKE_KEY, parseStake, type Stake } from "@/lib/trading/v2/stake";

/** The user's capital and risk per signal, remembered in this browser. */
export function useStake() {
  const [stake, setStakeState] = useState<Stake>(DEFAULT_STAKE);
  useEffect(() => {
    const t = window.setTimeout(() => {
      try { setStakeState(parseStake(window.localStorage.getItem(STAKE_KEY))); } catch { /* storage unavailable */ }
    }, 0);
    return () => window.clearTimeout(t);
  }, []);
  const setStake = (next: Stake) => {
    setStakeState(next);
    try { window.localStorage.setItem(STAKE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };
  return { stake, setStake };
}

/** Compact "Modal $10.000 · risiko 1%" control. */
export function StakeControl({ stake, onChange }: { stake: Stake; onChange: (s: Stake) => void }) {
  const [draft, setDraft] = useState(String(stake.capital));
  useEffect(() => { const t = window.setTimeout(() => setDraft(String(stake.capital)), 0); return () => window.clearTimeout(t); }, [stake.capital]);
  const commit = () => {
    const v = Math.round(Number(draft.replace(/[^\d]/g, "")));
    if (v >= 10 && v <= 100_000_000) onChange({ ...stake, capital: v }); else setDraft(String(stake.capital));
  };
  return <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--ha-line)] bg-[var(--ha-bg)] px-3 py-2">
    <Wallet size={15} className="text-[var(--ha-cyan)]"/>
    <label className="flex items-center gap-1.5 text-[12px] text-[var(--ha-muted)]">Modal
      <span className="flex items-center rounded-md border border-[var(--ha-line-strong)] bg-[var(--ha-surface)] px-2 focus-within:border-[var(--ha-cyan)]">
        <span className="text-[var(--ha-faint)]">$</span>
        <input inputMode="numeric" value={Number(draft || 0).toLocaleString("en-US")} aria-label="Modal dalam dolar"
          onChange={e => setDraft(e.target.value.replace(/[^\d]/g, ""))} onBlur={commit} onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
          className="w-[84px] bg-transparent py-1 pl-1 text-[13px] font-semibold tabular-nums text-[var(--ha-ink)] outline-none"/>
      </span>
    </label>
    <span className="text-[12px] text-[var(--ha-muted)]">risiko</span>
    <div className="ha-seg" role="radiogroup" aria-label="Risiko per sinyal">
      {RISK_OPTIONS.map(r => <button key={r} type="button" role="radio" aria-checked={stake.riskPct === r} aria-pressed={stake.riskPct === r}
        onClick={() => onChange({ ...stake, riskPct: r })}>{r.toLocaleString("id-ID")}%</button>)}
    </div>
  </div>;
}
