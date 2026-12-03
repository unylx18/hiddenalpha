"use client";

import { useEffect, useMemo, useState } from "react";
import { Calculator, ChevronDown, CircleAlert, ShieldCheck } from "lucide-react";
import { calculateV2PositionSize, type V2SizingDirection, type V2SizingInput, type V2SizingSymbol } from "@/lib/trading/v2/position-sizing";
import DisciplinePanel from "./discipline-panel";

/** Linear USDT contracts size the same for every coin, so one "Crypto" choice covers them all. */
const MARKETS: { id: V2SizingSymbol; label: string; forex: boolean; hint?: string }[] = [
  { id: "BTCUSDT", label: "Crypto (USDT)", forex: false },
  { id: "XAUUSD", label: "Emas XAU/USD", forex: true, hint: "Umumnya 100 oz per 1 lot" },
  { id: "EURUSD", label: "EUR/USD", forex: true, hint: "Umumnya 100.000 unit per 1 lot" },
  { id: "GBPUSD", label: "GBP/USD", forex: true, hint: "Umumnya 100.000 unit per 1 lot" },
];
const STORE = "hiddenalpha:risk-inputs";
const usd = (v: number) => v.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const num = (v: number, d = 6) => v.toLocaleString("en-US", { maximumFractionDigits: d });

function Field({ label, value, set, hint, placeholder, prefix, suffix }: { label: string; value: string; set: (v: string) => void; hint?: string; placeholder?: string; prefix?: string; suffix?: string }) {
  return <label className="flex min-w-0 flex-col gap-1.5">
    <span className="text-[12px] font-medium text-[var(--ha-muted)]">{label}</span>
    <span className="flex items-center rounded-xl border border-[var(--ha-line-strong)] bg-[var(--ha-bg)] px-3 focus-within:border-[var(--ha-cyan)]">
      {prefix && <span className="text-[var(--ha-faint)]">{prefix}</span>}
      <input type="text" inputMode="decimal" value={value} onChange={e => set(e.target.value.replace(",", "."))} placeholder={placeholder}
        className="min-w-0 flex-1 bg-transparent py-2.5 pl-1 text-[15px] font-semibold tabular-nums text-[var(--ha-ink)] outline-none placeholder:font-normal placeholder:text-[var(--ha-faint)]"/>
      {suffix && <span className="text-[13px] text-[var(--ha-faint)]">{suffix}</span>}
    </span>
    {hint && <span className="text-[11px] leading-4 text-[var(--ha-faint)]">{hint}</span>}
  </label>;
}

export default function V2RiskCalculator() {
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
  const m = MARKETS.find(x => x.id === market)!;

  // Remember capital and risk; prefill entry/stop/target from links like /risk?entry=..&stop=..
  useEffect(() => {
    const t = window.setTimeout(() => {
      try { const v = JSON.parse(window.localStorage.getItem(STORE) ?? "{}"); if (v.equity) setEquity(String(v.equity)); if (v.risk) setRiskPercent(String(v.risk)); } catch { /* ignore */ }
      const q = new URLSearchParams(window.location.search);
      const n = (k: string) => { const v = q.get(k); return v && Number(v) > 0 ? v : null; };
      if (n("entry")) setEntry(n("entry")!); if (n("stop")) setStop(n("stop")!); if (n("target")) setTarget(n("target")!);
      if (q.get("side") === "SHORT") setDirection("SHORT");
    }, 0);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => { try { window.localStorage.setItem(STORE, JSON.stringify({ equity, risk: riskPercent })); } catch { /* ignore */ } }, [equity, riskPercent]);
  useEffect(() => { const t = window.setTimeout(() => setContractUnits(market === "XAUUSD" ? "100" : m.forex ? "100000" : ""), 0); return () => window.clearTimeout(t); }, [market, m.forex]);

  const calculated = useMemo(() => {
    if (!entry.trim() || !stop.trim()) return { result: null, error: "Isi harga entry dan stop loss untuk menghitung." };
    if (m.forex && !contractUnits.trim()) return { result: null, error: "Isi ukuran kontrak per lot dari broker-mu." };
    const input: V2SizingInput = {
      symbol: market, direction, equityUsd: Number(equity), riskPercent: Number(riskPercent),
      entry: Number(entry), stop: Number(stop), target: target.trim() ? Number(target) : undefined,
      roundTripFeesBps: Number(feesBps), slippageBps: Number(slippageBps),
      cryptoQuantityStep: m.forex ? undefined : Number(cryptoStep),
      contractUnitsPerLot: m.forex ? Number(contractUnits) : undefined,
      lotStep: m.forex ? Number(lotStep) : undefined,
    };
    try { return { result: calculateV2PositionSize(input), error: "" }; }
    catch (cause) { return { result: null, error: cause instanceof Error ? cause.message : "Input belum valid" }; }
  }, [market, direction, equity, riskPercent, entry, stop, target, feesBps, slippageBps, cryptoStep, contractUnits, lotStep, m.forex]);
  const r = calculated.result;
  const lev = r && Number(equity) > 0 ? r.notionalUsd / Number(equity) : null;

  return <main className="min-w-0">
    <header className="sticky top-14 z-30 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] px-4 py-3 backdrop-blur-xl lg:top-0 lg:px-6">
      <h1 className="text-[18px] font-semibold tracking-tight">Kalkulator Risiko</h1>
      <p className="text-[11px] text-[var(--ha-faint)]">Hitung ukuran posisi dari modal dan stop loss, sebelum masuk trade</p>
    </header>
    <div className="mx-auto grid max-w-[1160px] gap-4 px-3 py-4 md:px-4 md:py-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(320px,.9fr)] lg:px-6">
      <section className="ha-panel space-y-4 p-4 md:p-5">
        <div className="flex items-center gap-2"><Calculator size={17} className="text-[var(--ha-cyan)]"/><h2 className="text-[14px] font-semibold">Rencana trade</h2></div>
        <div className="ha-seg ha-no-scrollbar w-full overflow-x-auto">{MARKETS.map(x => <button key={x.id} type="button" aria-pressed={market === x.id} onClick={() => setMarket(x.id)} className="flex-1">{x.label}</button>)}</div>
        <div className="grid grid-cols-2 gap-2">
          {(["LONG", "SHORT"] as const).map(d => <button key={d} type="button" onClick={() => setDirection(d)} aria-pressed={direction === d}
            className={"rounded-xl border py-2.5 text-[14px] font-bold tracking-wider transition " + (direction === d
              ? d === "LONG" ? "border-[var(--ha-bull)] bg-[var(--ha-bull-soft)] text-[var(--ha-bull)]" : "border-[var(--ha-bear)] bg-[var(--ha-bear-soft)] text-[var(--ha-bear)]"
              : "border-[var(--ha-line-strong)] text-[var(--ha-muted)]")}>{d === "LONG" ? "LONG · beli" : "SHORT · jual"}</button>)}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Modal" value={equity} set={setEquity} prefix="$"/>
          <Field label="Risiko per trade" value={riskPercent} set={setRiskPercent} suffix="%" hint="Disarankan 0,5–2%"/>
          <Field label="Harga entry" value={entry} set={setEntry} placeholder="0.00"/>
          <Field label="Stop loss" value={stop} set={setStop} placeholder="0.00"/>
          <div className="col-span-2"><Field label="Target (opsional)" value={target} set={setTarget} placeholder="Untuk hitung reward : risk"/></div>
        </div>
        <button type="button" onClick={() => setAdvanced(v => !v)} aria-expanded={advanced} className="flex w-full items-center justify-between rounded-xl border border-[var(--ha-line)] px-3 py-2.5 text-[13px] text-[var(--ha-muted)]">
          Pengaturan lanjutan (biaya, slippage, ukuran lot)<ChevronDown size={16} className={advanced ? "rotate-180 transition" : "transition"}/>
        </button>
        {advanced && <div className="grid grid-cols-2 gap-3">
          <Field label="Biaya bolak-balik" value={feesBps} set={setFeesBps} suffix="bps" hint="10 bps = 0,10%"/>
          <Field label="Slippage" value={slippageBps} set={setSlippageBps} suffix="bps"/>
          {m.forex ? <>
            <Field label="Unit per 1 lot" value={contractUnits} set={setContractUnits} hint={m.hint}/>
            <Field label="Kelipatan lot" value={lotStep} set={setLotStep} hint="Umumnya 0,01"/>
          </> : <Field label="Kelipatan jumlah koin" value={cryptoStep} set={setCryptoStep} hint="Cek minimum di exchange-mu"/>}
        </div>}
      </section>

      <section className="ha-panel h-fit space-y-4 p-4 md:p-5 lg:sticky lg:top-6">
        <div className="flex items-center gap-2"><ShieldCheck size={17} className="text-[var(--ha-bull)]"/><h2 className="text-[14px] font-semibold">Ukuran posisi</h2></div>
        {calculated.error && <p role="status" className="flex items-start gap-2 rounded-xl border border-[var(--ha-line-strong)] bg-[var(--ha-panel-2)] p-3 text-[13px] text-[var(--ha-muted)]"><CircleAlert size={15} className="mt-0.5 shrink-0"/>{calculated.error}</p>}
        {r && <>
          <div className="rounded-xl border border-[rgba(34,200,245,.35)] bg-[radial-gradient(120%_140%_at_0%_0%,rgba(34,200,245,.16),transparent_60%),var(--ha-panel-2)] p-4">
            <div className="text-[12px] text-[var(--ha-muted)]">{m.forex ? "Buka posisi" : "Nilai posisi"}</div>
            <div className="mt-1 text-[30px] font-bold leading-none tabular-nums">{m.forex ? `${r.lots?.toFixed(2) ?? "—"} lot` : usd(r.notionalUsd)}</div>
            <div className="mt-2 text-[13px] text-[var(--ha-muted)]">{m.forex ? `${num(r.quantity, 2)} unit · nilai ${usd(r.notionalUsd)}` : `${num(r.quantity, 8)} koin`}
              {lev !== null && <> · setara <b className={lev > 5 ? "text-[var(--ha-warn)]" : "text-[var(--ha-ink)]"}>{lev.toFixed(1)}× modal</b></>}</div>
          </div>
          <dl className="grid grid-cols-2 gap-2 text-[13px]">
            {[
              ["Maksimal rugi", usd(r.riskBudgetUsd), "text-[var(--ha-bear)]"],
              ["Rugi jika stop kena", usd(r.estimatedStopLossUsd), "text-[var(--ha-bear)]"],
              ["Reward : risk", r.netRiskReward === null ? "—" : `1 : ${r.netRiskReward.toFixed(2)}`, r.netRiskReward !== null && r.netRiskReward >= 2 ? "text-[var(--ha-bull)]" : ""],
              ["Untung jika target", r.estimatedTargetNetUsd === null ? "—" : usd(r.estimatedTargetNetUsd), "text-[var(--ha-bull)]"],
              ["Biaya perkiraan", usd(r.estimatedRoundTripCostUsd), ""],
              ["Jarak stop", num(r.stopDistance, 6), ""],
            ].map(([k, v, cls]) => <div key={k} className="rounded-xl bg-[var(--ha-bg)] px-3 py-2.5">
              <dt className="text-[11px] text-[var(--ha-faint)]">{k}</dt><dd className={"mt-0.5 font-semibold tabular-nums " + cls}>{v}</dd></div>)}
          </dl>
          {lev !== null && lev > 5 && <p className="rounded-xl border border-[rgba(245,185,66,.35)] bg-[rgba(245,185,66,.08)] p-3 text-[12px] leading-5 text-[var(--ha-warn)]">Butuh leverage di atas 5×. Stop-mu sangat dekat; pertimbangkan risiko lebih kecil atau stop yang lebih wajar.</p>}
        </>}
        <p className="text-[11px] leading-5 text-[var(--ha-faint)]">Perhitungan di perangkatmu, tidak ada order yang dikirim. Cek ukuran kontrak, minimum order dan biaya di exchange atau broker-mu. Stop bisa tereksekusi lebih buruk saat pasar bergerak cepat.</p>
      </section>

      {r && <div className="lg:col-span-2"><DisciplinePanel equityUsd={Number(equity)} plannedRiskPercent={Number(riskPercent)} plannedLossUsd={r.estimatedStopLossUsd} netRiskReward={r.netRiskReward}/></div>}
    </div>
  </main>;
}
