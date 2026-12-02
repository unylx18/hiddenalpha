"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowLeft, Calculator, CircleAlert, Info, LockKeyhole, ShieldCheck } from "lucide-react";
import { calculateV2PositionSize, type V2SizingDirection, type V2SizingInput, type V2SizingSymbol } from "@/lib/trading/v2/position-sizing";
import { instruments, order } from "./instruments";
import { Mark } from "./brand";
import DisciplinePanel from "./discipline-panel";

function usd(value: number) {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
}
function pretty(value: number, digits = 6) {
  return value.toLocaleString("en-US", { maximumFractionDigits: digits });
}
function Field({ label, value, set, hint, placeholder }: {
  label: string;
  value: string;
  set: (value: string) => void;
  hint?: string;
  placeholder?: string;
}) {
  return <label className="flex min-w-0 flex-col gap-1.5">
    <span className="text-[11px] font-semibold text-[#8eb2c5]">{label}</span>
    <input type="text" inputMode="decimal" value={value} onChange={e => set(e.target.value)}
      placeholder={placeholder ?? "Enter value"}
      className="w-full rounded-lg border border-[#14364d] bg-[#071723] px-3 py-2.5 text-[13px] text-[#8fe3fb] outline-none placeholder:text-[#5d8094] focus:border-[#22c8f5]"/>
    {hint && <span className="text-[10px] leading-4 text-[#8eb2c5]">{hint}</span>}
  </label>;
}

export default function V2RiskCalculator() {
  const [symbol, setSymbol] = useState<V2SizingSymbol>("BTCUSDT");
  const [direction, setDirection] = useState<V2SizingDirection>("LONG");
  const [equity, setEquity] = useState("1000");
  const [riskPercent, setRiskPercent] = useState("1");
  const [entry, setEntry] = useState("");
  const [stop, setStop] = useState("");
  const [target, setTarget] = useState("");
  const [feesBps, setFeesBps] = useState("9");
  const [slippageBps, setSlippageBps] = useState("5");
  const [cryptoStep, setCryptoStep] = useState("0.000001");
  const [contractUnits, setContractUnits] = useState("");
  const [lotStep, setLotStep] = useState("0.01");
  const forex = instruments[symbol].market === "forex";

  const calculated = useMemo(() => {
    if (!entry.trim() || !stop.trim()) return { result: null, error: "Enter an entry and stop-loss price to calculate." };
    if (forex && !contractUnits.trim()) return {result: null, error: "Enter the verified contract size from your broker before calculating Forex lots."};
    const input: V2SizingInput = {
      symbol, direction, equityUsd: Number(equity), riskPercent: Number(riskPercent),
      entry: Number(entry), stop: Number(stop), target: target.trim() ? Number(target) : undefined,
      roundTripFeesBps: Number(feesBps), slippageBps: Number(slippageBps),
      cryptoQuantityStep: forex ? undefined : Number(cryptoStep),
      contractUnitsPerLot: forex ? Number(contractUnits) : undefined,
      lotStep: forex ? Number(lotStep) : undefined,
    };
    try {
      return { result: calculateV2PositionSize(input), error: "" };
    } catch (cause) {
      return { result: null, error: cause instanceof Error ? cause.message : "Invalid sizing inputs" };
    }
  }, [symbol, direction, equity, riskPercent, entry, stop, target,
    feesBps, slippageBps, cryptoStep, contractUnits, lotStep, forex]);

  const result = calculated.result;
  const fieldCard = "rounded-xl border border-[#14364d] bg-[#0a1e2d] p-4";
  return <main className="min-h-screen bg-[#05111a] px-4 py-6 font-sans text-[#8fe3fb] md:px-8">
    <div className="mx-auto max-w-[1160px] space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#14364d] pb-5">
        <div className="flex items-center gap-3">
          <Mark/>
          <div>
            <div className="text-[10px] font-semibold tracking-[.2em] text-[#22c8f5]">HIDDEN ALPHA V2</div>
            <h1 className="text-[24px] font-extrabold tracking-tight">Risk Manager</h1>
            <p className="mt-1 text-[11px] text-[#8eb2c5]">Offline position sizing · Manual inputs · No broker connection</p>
          </div>
        </div>
        <Link href="/terminal" className="inline-flex items-center gap-2 rounded-lg border border-[#1d4a66] bg-[#0d2638] px-4 py-2 text-[12px] font-semibold text-[#8fe3fb] hover:bg-[#0d2638]">
          <ArrowLeft size={15}/> Back to Trading Terminal
        </Link>
      </header>
      <div className="flex items-start gap-3 rounded-lg border border-[#14364d] bg-[#0d2638] p-3 text-[11px] leading-5 text-[#8fe3fb]">
        <LockKeyhole size={17} className="mt-0.5 shrink-0 text-[#22c8f5]"/>
        <span>Calculations stay on this page and nothing is submitted to an exchange. Only your discipline rules are saved, in this browser. USD-equivalent account is assumed; confirm actual broker contract, minimum quantity, spread and funding before trading. A stop order may fill worse than modeled.</span>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(310px,.9fr)]">
        <section className={fieldCard + " space-y-5"}>
          <div className="flex items-center gap-2 border-b border-[#14364d] pb-3">
            <Calculator size={17} className="text-[#22c8f5]"/><h2 className="text-[14px] font-bold">Position inputs</h2>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-semibold text-[#8eb2c5]">Instrument</span>
              <select value={symbol} onChange={e=>setSymbol(e.target.value as V2SizingSymbol)}
                className="rounded-lg border border-[#14364d] bg-[#071723] px-3 py-2.5 text-[13px] outline-none focus:border-[#22c8f5]">
                {order.map(id=><option key={id} value={id}>{id} · {instruments[id].name}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-semibold text-[#8eb2c5]">Direction</span>
              <select value={direction} onChange={e=>setDirection(e.target.value as V2SizingDirection)}
                className="rounded-lg border border-[#14364d] bg-[#071723] px-3 py-2.5 text-[13px] outline-none focus:border-[#22c8f5]">
                <option value="LONG">LONG / Buy</option><option value="SHORT">SHORT / Sell</option>
              </select>
            </label>
            <Field label="Account equity (USD)" value={equity} set={setEquity}/>
            <Field label="Risk per trade (%)" value={riskPercent} set={setRiskPercent} hint="Risk cap: 5% · Example starting value: 1%"/>
            <Field label="Entry price (USD)" value={entry} set={setEntry} placeholder="Enter planned entry"/>
            <Field label="Stop-loss price (USD)" value={stop} set={setStop} placeholder="Enter planned stop"/>
            <Field label="Take-profit price (USD, optional)" value={target} set={setTarget}/>
            <Field label="Round-trip fees (basis points)" value={feesBps} set={setFeesBps} hint="10 bps = 0.10%; both entry and exit combined"/>
            <Field label="Total adverse slippage (basis points)" value={slippageBps} set={setSlippageBps} hint="A planning estimate, not a maximum guaranteed fill cost"/>
            {forex ? <>
              <Field label="Broker contract units per lot" value={contractUnits} set={setContractUnits}
                placeholder="Required from broker specification" hint={symbol==="XAUUSD"?"Gold: enter the broker's ounces per 1.00 lot.":"FX: enter the broker's base-currency units per 1.00 lot."}/>
              <Field label="Lot increment" value={lotStep} set={setLotStep} hint="Example: 0.01. Confirm with your broker."/>
            </> : <Field label="Exchange quantity increment" value={cryptoStep} set={setCryptoStep} hint="Enter your exchange's permitted step; 0.000001 is an editable example, not a live specification."/>}
          </div>
        </section>
        <section className={fieldCard + " h-fit space-y-4"}>
          <div className="flex items-center gap-2 border-b border-[#14364d] pb-3">
            <ShieldCheck size={17} className="text-[#1fc47f]"/><h2 className="text-[14px] font-bold">Position sizing result</h2>
          </div>
          {calculated.error && <div role="status" className="rounded-lg border border-[#1d4a66] bg-[#0d2638] p-3 text-[12px] text-[#8eb2c5]">
            <CircleAlert className="mr-2 inline" size={15}/>{calculated.error}
          </div>}
          {result && <>
            <div className="rounded-lg border border-[#14364d] bg-[#0d2638] p-4">
              <div className="text-[11px] text-[#8eb2c5]">Maximum modeled risk budget</div>
              <div className="mt-2 text-[28px] font-extrabold text-[#1fc47f]">{usd(result.riskBudgetUsd)}</div>
              <p className="mt-1 text-[10px] text-[#8eb2c5]">Estimated stop loss including modeled fees and slippage: {usd(result.estimatedStopLossUsd)}</p>
            </div>
            <dl className="space-y-3 text-[12px]">
              {[
                ["Order quantity", pretty(result.quantity, 8) + (forex?" base units / oz":" asset units")],
                ...(forex?[["Calculated lots", result.lots?.toFixed(4) ?? "—"]]:[]),
                ["Notional size", usd(result.notionalUsd)],
                ["Stop distance", pretty(result.stopDistance, 6)],
                ["Estimated round-trip costs", usd(result.estimatedRoundTripCostUsd)],
                ["Risk budget used", result.riskUtilizationPercent.toFixed(2)+"%"],
                ["Gross R:R", result.grossRiskReward === null ? "—" : result.grossRiskReward.toFixed(2)+"R"],
                ["Estimated net R:R", result.netRiskReward === null ? "—" : result.netRiskReward.toFixed(2)+"R"],
                ["Estimated net target P&L", result.estimatedTargetNetUsd === null ? "—" : usd(result.estimatedTargetNetUsd)],
              ].map(([key,value])=><div key={key} className="flex items-start justify-between gap-3 border-b border-[#0f2a3d] pb-2">
                <dt className="text-[#8eb2c5]">{key}</dt><dd className="text-right font-semibold">{value}</dd>
              </div>)}
            </dl>
          </>}
          <div className="flex items-start gap-2 border-t border-[#14364d] pt-4 text-[11px] leading-5 text-[#8eb2c5]">
            <Info size={15} className="mt-0.5 shrink-0 text-[#22c8f5]"/>
            <span>Not an execution recommendation. Crypto assumes linear USD/USDT-quoted quantity. Forex account is USD with USD-quoted instruments only; the actual broker contract/lot step must be verified. No margin, liquidation, spread widening, financing or guaranteed stop execution is modeled.</span>
          </div>
        </section>
      </div>
      {result && <DisciplinePanel equityUsd={Number(equity)} plannedRiskPercent={Number(riskPercent)}
        plannedLossUsd={result.estimatedStopLossUsd} netRiskReward={result.netRiskReward}/>}
    </div>
  </main>;
}
