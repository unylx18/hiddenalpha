"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Calculator, ChevronDown, CircleAlert, ShieldCheck } from "lucide-react";
import { calculateV2PositionSize, type V2SizingDirection, type V2SizingInput, type V2SizingSymbol } from "@/lib/trading/v2/position-sizing";
import { useI18n } from "@/components/i18n/provider";
import { useAccount } from "@/components/account/account-context";
import { markChecklist } from "@/lib/account/checklist";
import DisciplinePanel from "./discipline-panel";

/** Linear USDT contracts size the same for every coin, so one "Crypto" choice covers them all. */
const MARKET_IDS: { id: V2SizingSymbol; forex: boolean }[] = [
  { id: "BTCUSDT", forex: false },
  { id: "XAUUSD", forex: true },
  { id: "EURUSD", forex: true },
  { id: "GBPUSD", forex: true },
];
const STORE = "hiddenalpha:risk-inputs";
const usd = (v: number) => v.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const num = (v: number, d = 6) => v.toLocaleString("en-US", { maximumFractionDigits: d });

function Field({ label, value, set, hint, placeholder, prefix, suffix, commit = false }: { label: string; value: string; set: (v: string) => void; hint?: string; placeholder?: string; prefix?: string; suffix?: string; commit?: boolean }) {
  return <label className="flex min-w-0 flex-col gap-1.5">
    <span className="text-[12px] font-medium text-[var(--ha-muted)]">{label}</span>
    <span className="flex items-center rounded-xl border border-[var(--ha-line-strong)] bg-[var(--ha-bg)] px-3 focus-within:border-[var(--ha-cyan)]">
      {prefix && <span className="text-[var(--ha-faint)]">{prefix}</span>}
      <input type="text" inputMode="decimal" value={value} onChange={e => { set(e.target.value.replace(",", ".")); if (commit) markChecklist("risk"); }} placeholder={placeholder}
        className="min-w-0 flex-1 bg-transparent py-2.5 pl-1 text-[15px] font-semibold tabular-nums text-[var(--ha-ink)] outline-none placeholder:font-normal placeholder:text-[var(--ha-faint)]"/>
      {suffix && <span className="text-[13px] text-[var(--ha-faint)]">{suffix}</span>}
    </span>
    {hint && <span className="text-[11px] leading-4 text-[var(--ha-faint)]">{hint}</span>}
  </label>;
}

export default function V2RiskCalculator() {
  const { t } = useI18n();
  const account = useAccount();
  const rcopy = t.risk;
  const markets: { id: V2SizingSymbol; forex: boolean; label: string; hint?: string }[] = [
    { ...MARKET_IDS[0], label: rcopy.crypto },
    { ...MARKET_IDS[1], label: rcopy.gold, hint: rcopy.goldHint },
    { ...MARKET_IDS[2], label: "EUR/USD", hint: rcopy.eurHint },
    { ...MARKET_IDS[3], label: "GBP/USD", hint: rcopy.gbpHint },
  ];
  const [market, setMarket] = useState<V2SizingSymbol>("BTCUSDT");
  const [direction, setDirection] = useState<V2SizingDirection>("LONG");
  const [equity, setEquity] = useState("1000");
  const [riskPercent, setRiskPercent] = useState("1");
  const [entry, setEntry] = useState("");
  const [stop, setStop] = useState("");
  const [target, setTarget] = useState("");
  const [feesBps, setFeesBps] = useState("11");
  const [slippageBps, setSlippageBps] = useState("5");
  const [cryptoStep, setCryptoStep] = useState("0.001");
  const [contractUnits, setContractUnits] = useState("");
  const [lotStep, setLotStep] = useState("0.01");
  const [advanced, setAdvanced] = useState(false);
  const m = markets.find(x => x.id === market)!;
  const prefsReady = useRef(false);

  // Remember capital and risk; prefill entry/stop/target from links like /risk?entry=..&stop=..
  useEffect(() => {
    const t = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(STORE);
        const v = raw ? JSON.parse(raw) as { equity?: string; risk?: string } : {};
        if (v.equity) setEquity(String(v.equity));
        if (raw && v.risk) setRiskPercent(String(v.risk));
        else if (account?.onboarding.riskPercent) setRiskPercent(String(account.onboarding.riskPercent));
      } catch { /* ignore */ }
      prefsReady.current = true;
      const q = new URLSearchParams(window.location.search);
      const n = (k: string) => { const v = q.get(k); return v && Number(v) > 0 ? v : null; };
      if (n("entry")) setEntry(n("entry")!); if (n("stop")) setStop(n("stop")!); if (n("target")) setTarget(n("target")!);
      if (q.get("side") === "SHORT") setDirection("SHORT");
    }, 0);
    return () => window.clearTimeout(t);
  }, [account?.onboarding.riskPercent]);
  useEffect(() => {
    if (!prefsReady.current) return;
    try { window.localStorage.setItem(STORE, JSON.stringify({ equity, risk: riskPercent })); } catch { /* ignore */ }
  }, [equity, riskPercent]);
  useEffect(() => { const t = window.setTimeout(() => setContractUnits(market === "XAUUSD" ? "100" : m.forex ? "100000" : ""), 0); return () => window.clearTimeout(t); }, [market, m.forex]);

  const calculated = useMemo(() => {
    if (!entry.trim() || !stop.trim()) return { result: null, error: rcopy.needEntry };
    if (m.forex && !contractUnits.trim()) return { result: null, error: rcopy.needContract };
    const input: V2SizingInput = {
      symbol: market, direction, equityUsd: Number(equity), riskPercent: Number(riskPercent),
      entry: Number(entry), stop: Number(stop), target: target.trim() ? Number(target) : undefined,
      roundTripFeesBps: Number(feesBps), slippageBps: Number(slippageBps),
      cryptoQuantityStep: m.forex ? undefined : Number(cryptoStep),
      contractUnitsPerLot: m.forex ? Number(contractUnits) : undefined,
      lotStep: m.forex ? Number(lotStep) : undefined,
    };
    try { return { result: calculateV2PositionSize(input), error: "" }; }
    catch (cause) { return { result: null, error: cause instanceof Error ? cause.message : rcopy.invalid }; }
  }, [market, direction, equity, riskPercent, entry, stop, target, feesBps, slippageBps, cryptoStep, contractUnits, lotStep, m.forex, rcopy.needEntry, rcopy.needContract, rcopy.invalid]);
  const r = calculated.result;
  const lev = r && Number(equity) > 0 ? r.notionalUsd / Number(equity) : null;

  return <main className="min-w-0">
    <header className="sticky top-14 z-30 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] px-4 py-3 backdrop-blur-xl lg:top-0 lg:px-6">
      <h1 className="text-[18px] font-semibold tracking-tight">{rcopy.title}</h1>
      <p className="text-[11px] text-[var(--ha-faint)]">{rcopy.subtitle}</p>
    </header>
    <div className="mx-auto grid max-w-[1160px] gap-4 px-3 py-4 md:px-4 md:py-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(320px,.9fr)] lg:px-6">
      <section className="ha-panel space-y-4 p-4 md:p-5">
        <div className="flex items-center gap-2"><Calculator size={17} className="text-[var(--ha-cyan)]"/><h2 className="text-[14px] font-semibold">{rcopy.plan}</h2></div>
        <div className="ha-seg ha-no-scrollbar w-full overflow-x-auto">{markets.map(x => <button key={x.id} type="button" aria-pressed={market === x.id} onClick={() => setMarket(x.id)} className="flex-1">{x.label}</button>)}</div>
        <div className="grid grid-cols-2 gap-2">
          {(["LONG", "SHORT"] as const).map(d => <button key={d} type="button" onClick={() => setDirection(d)} aria-pressed={direction === d}
            className={"rounded-xl border py-2.5 text-[14px] font-bold tracking-wider transition " + (direction === d
              ? d === "LONG" ? "border-[var(--ha-bull)] bg-[var(--ha-bull-soft)] text-[var(--ha-bull)]" : "border-[var(--ha-bear)] bg-[var(--ha-bear-soft)] text-[var(--ha-bear)]"
              : "border-[var(--ha-line-strong)] text-[var(--ha-muted)]")}>{d === "LONG" ? rcopy.long : rcopy.short}</button>)}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={rcopy.equity} value={equity} set={setEquity} prefix="$"/>
          <Field label={rcopy.risk} value={riskPercent} set={setRiskPercent} suffix="%" hint={rcopy.riskHint} commit/>
          <Field label={rcopy.entry} value={entry} set={setEntry} placeholder="0.00"/>
          <Field label={rcopy.stop} value={stop} set={setStop} placeholder="0.00"/>
          <div className="col-span-2"><Field label={rcopy.target} value={target} set={setTarget} placeholder={rcopy.targetHint}/></div>
        </div>
        <button type="button" onClick={() => setAdvanced(v => !v)} aria-expanded={advanced} className="flex w-full items-center justify-between rounded-xl border border-[var(--ha-line)] px-3 py-2.5 text-[13px] text-[var(--ha-muted)]">
          {rcopy.advanced}<ChevronDown size={16} className={advanced ? "rotate-180 transition" : "transition"}/>
        </button>
        {advanced && <div className="grid grid-cols-2 gap-3">
          <Field label={rcopy.fees} value={feesBps} set={setFeesBps} suffix="bps" hint={rcopy.feesHint}/>
          <Field label={rcopy.slippage} value={slippageBps} set={setSlippageBps} suffix="bps"/>
          {m.forex ? <>
            <Field label={rcopy.unitsPerLot} value={contractUnits} set={setContractUnits} hint={m.hint}/>
            <Field label={rcopy.lotStep} value={lotStep} set={setLotStep} hint={rcopy.lotHint}/>
          </> : <Field label={rcopy.coinStep} value={cryptoStep} set={setCryptoStep} hint={rcopy.coinHint}/>}
        </div>}
      </section>

      <section className="ha-panel h-fit space-y-4 p-4 md:p-5 lg:sticky lg:top-6">
        <div className="flex items-center gap-2"><ShieldCheck size={17} className="text-[var(--ha-bull)]"/><h2 className="text-[14px] font-semibold">{rcopy.sizeTitle}</h2></div>
        {calculated.error && <p role="status" className="flex items-start gap-2 rounded-xl border border-[var(--ha-line-strong)] bg-[var(--ha-panel-2)] p-3 text-[13px] text-[var(--ha-muted)]"><CircleAlert size={15} className="mt-0.5 shrink-0"/>{calculated.error}</p>}
        {r && <>
          <div className="rounded-xl border border-[rgba(34,200,245,.35)] bg-[radial-gradient(120%_140%_at_0%_0%,rgba(34,200,245,.16),transparent_60%),var(--ha-panel-2)] p-4">
            <div className="text-[12px] text-[var(--ha-muted)]">{m.forex ? rcopy.openPosition : rcopy.notional}</div>
            <div className="mt-1 text-[30px] font-bold leading-none tabular-nums">{m.forex ? rcopy.lots(r.lots?.toFixed(2) ?? "—") : usd(r.notionalUsd)}</div>
            <div className="mt-2 text-[13px] text-[var(--ha-muted)]">{m.forex ? rcopy.forexUnits(num(r.quantity, 2), usd(r.notionalUsd)) : rcopy.coins(num(r.quantity, 8))}
              {lev !== null && <> · <b className={lev > 5 ? "text-[var(--ha-warn)]" : "text-[var(--ha-ink)]"}>{rcopy.leverage(lev.toFixed(1))}</b></>}</div>
          </div>
          <dl className="grid grid-cols-2 gap-2 text-[13px]">
            {[
              [rcopy.maxLoss, usd(r.riskBudgetUsd), "text-[var(--ha-bear)]"],
              [rcopy.lossAtStop, usd(r.estimatedStopLossUsd), "text-[var(--ha-bear)]"],
              [rcopy.reward, r.netRiskReward === null ? "—" : `1 : ${r.netRiskReward.toFixed(2)}`, r.netRiskReward !== null && r.netRiskReward >= 2 ? "text-[var(--ha-bull)]" : ""],
              [rcopy.profitAtTarget, r.estimatedTargetNetUsd === null ? "—" : usd(r.estimatedTargetNetUsd), "text-[var(--ha-bull)]"],
              [rcopy.estFees, usd(r.estimatedRoundTripCostUsd), ""],
              [rcopy.stopDistance, num(r.stopDistance, 6), ""],
            ].map(([k, v, cls]) => <div key={k} className="rounded-xl bg-[var(--ha-bg)] px-3 py-2.5">
              <dt className="text-[11px] text-[var(--ha-faint)]">{k}</dt><dd className={"mt-0.5 font-semibold tabular-nums " + cls}>{v}</dd></div>)}
          </dl>
          {lev !== null && lev > 5 && <p className="rounded-xl border border-[rgba(245,185,66,.35)] bg-[rgba(245,185,66,.08)] p-3 text-[12px] leading-5 text-[var(--ha-warn)]">{rcopy.highLev}</p>}
        </>}
        <p className="text-[11px] leading-5 text-[var(--ha-faint)]">{rcopy.footnote}</p>
      </section>

      {r && <div className="lg:col-span-2"><DisciplinePanel equityUsd={Number(equity)} plannedRiskPercent={Number(riskPercent)} plannedLossUsd={r.estimatedStopLossUsd} netRiskReward={r.netRiskReward}/></div>}
    </div>
  </main>;
}
