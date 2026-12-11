"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  BookOpen, Download, FileUp, Pencil, Plus, ShieldAlert,
  Trash2, TrendingUp, X, Info, History, Loader2, FlaskConical,
} from "lucide-react";
import { AssetBadge } from "./brand";
import { getInstrument, order, type SymbolKey } from "./instruments";
import {
  JOURNAL_STORAGE_KEY, JOURNAL_MAX_TRADES, calculateJournalStatistics,
  decodeJournalStorage, exportJournalCsv, importJournalCsv,
  tradeNetPnl, validateClosedTrade, type ClosedTrade, type JournalDirection,
  type JournalSymbol,
} from "@/lib/trading/v2/journal";
import { useI18n } from "@/components/i18n/provider";
import { useAccount } from "@/components/account/account-context";
import { JOURNAL_UPDATE_EVENT, importSignalHistory, importSimulation, saveJournal, syncJournal } from "@/lib/trading/v2/journal-sync";
import { isSimulationTrade } from "@/lib/trading/v2/journal";

const UPDATE_EVENT = JOURNAL_UPDATE_EVENT;
const panel = "rounded-xl border border-[#14364d] bg-[#0a1e2d] p-4";

function subscribe(callback: () => void) {
  window.addEventListener(UPDATE_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(UPDATE_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}
function snapshot() {
  try { return window.localStorage.getItem(JOURNAL_STORAGE_KEY) ?? "[]"; }
  catch { return "[]"; }
}
function serverSnapshot() { return "[]"; }

function usd(value: number) {
  return value.toLocaleString("en-US", {
    style: "currency", currency: "USD", maximumFractionDigits: 2,
  });
}
function number(value: number, digits = 6) {
  return value.toLocaleString("en-US", { maximumFractionDigits: digits });
}
function dateInputValue(value = new Date()) {
  return new Date(value.getTime() - value.getTimezoneOffset() * 60_000)
    .toISOString().slice(0, 16);
}
function toInputTime(iso: string) { return dateInputValue(new Date(iso)); }
function parseInputTime(value: string) {
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) throw new Error("Enter valid open and close dates.");
  return d.toISOString();
}
type FormData = {
  symbol: JournalSymbol; direction: JournalDirection;
  quantity: string; entry: string; exit: string;
  feesUsd: string; riskUsd: string; openedAt: string; closedAt: string; notes: string;
};
const blankForm = (): FormData => ({
  symbol: "BTCUSDT", direction: "LONG",
  quantity: "", entry: "", exit: "", feesUsd: "0", riskUsd: "",
  // Keep server/client first render stable; user enters actual execution timestamps.
  openedAt: "", closedAt: "", notes: "",
});

function Field({ name, value, update, kind = "text", hint, placeholder }: {
  name: string; value: string; update: (value: string) => void;
  kind?: "text" | "datetime-local"; hint?: string; placeholder?: string;
}) {
  return <label className="flex min-w-0 flex-col gap-1.5">
    <span className="text-[11px] font-semibold text-[#8eb2c5]">{name}</span>
    <input type={kind} inputMode={kind === "text" ? "decimal" : undefined}
      value={value} onChange={event => update(event.target.value)}
      placeholder={placeholder ?? ""}
      className="min-w-0 w-full rounded-lg border border-[#14364d] bg-[#071723] px-3 py-2 text-[12px] text-[#8fe3fb] outline-none focus:border-[#22c8f5]"/>
    {hint && <span className="text-[10px] text-[#8eb2c5]">{hint}</span>}
  </label>;
}

function SummaryCard({label, value, note, color = "text-[#8fe3fb]"}: {
  label: string; value: string; note?: string; color?: string;
}) {
  return <div className={panel}>
    <div className="text-[11px] text-[#8eb2c5]">{label}</div>
    <div className={"mt-2 text-[21px] font-extrabold " + color}>{value}</div>
    {note && <div className="mt-1 text-[10px] text-[#8eb2c5]">{note}</div>}
  </div>;
}

function RealizedPnlChart({trades}: {trades: ClosedTrade[]}) {
  const stats = useMemo(()=>calculateJournalStatistics(trades),[trades]);
  if (stats.equityPoints.length < 2) return <div className="grid h-40 place-items-center text-[11px] text-[#8eb2c5]">Add at least two closed trades to see the curve.</div>;
  const values = [0, ...stats.equityPoints.map(p=>p.cumulativePnl)];
  const min = Math.min(...values), max = Math.max(...values);
  const pad = Math.max(1, (max-min)*.12);
  const low = min-pad, high = max+pad;
  const x = (i: number) => 26+i/Math.max(1,values.length-1)*650;
  const y = (v: number) => 174-(v-low)/(high-low)*150;
  const points = values.map((v,i)=>x(i).toFixed(2)+","+y(v).toFixed(2)).join(" ");
  return <div>
    <svg viewBox="0 0 720 204" role="img" aria-label="Realized cumulative net profit and loss by closed trade" className="w-full">
      <rect x="0" y="0" width="720" height="204" fill="#071723"/>
      {[0,.25,.5,.75,1].map(frac=><line key={frac} x1="26" x2="681" y1={24+frac*150} y2={24+frac*150} stroke="#14364d" strokeDasharray="3 5"/>)}
      {low <= 0 && high >= 0 && <line x1="26" x2="681" y1={y(0)} y2={y(0)} stroke="#8eb2c5" strokeDasharray="5 4" opacity=".7"/>}
      <polyline points={points} fill="none" stroke="#1fc47f" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round"/>
      <text x="690" y="28" fontSize="11" fill="#8eb2c5" textAnchor="end">{usd(max)}</text>
      <text x="690" y="190" fontSize="11" fill="#8eb2c5" textAnchor="end">{usd(min)}</text>
    </svg>
    <p className="mt-2 text-[10px] text-[#8eb2c5]">Cumulative realized net P&L from a zero baseline. Not a live account equity curve; deposits and open positions are excluded.</p>
  </div>;
}

export default function V2TradingJournal() {
  const { t } = useI18n();
  const j = t.journal;
  const raw = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const decoded = useMemo(() => {
    try { return { trades: decodeJournalStorage(raw), storageError: "" }; }
    catch (error) { return { trades: [] as ClosedTrade[], storageError: error instanceof Error ? error.message : "Stored journal cannot be read" }; }
  }, [raw]);
  const trades = decoded.trades;
  // Simulation trades (6-month backtest) can be shown with or without the real ones; summaries follow the choice.
  const [scope, setScope] = useState<"all" | "real" | "sim">("all");
  const scoped = useMemo(() => trades.filter(t => scope === "all" || (scope === "sim") === isSimulationTrade(t)), [trades, scope]);
  const stats = useMemo(()=>calculateJournalStatistics(scoped),[scoped]);
  const [form, setForm] = useState<FormData>(blankForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [alert, setAlert] = useState("");
  const [error, setError] = useState("");
  const [symbolFilter, setSymbolFilter] = useState("ALL");
  const [showAll, setShowAll] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const account = useAccount();
  const [synced, setSynced] = useState(false);
  const [busy, setBusy] = useState(false);
  // Signed in: the account is the source of truth; this browser keeps a copy.
  useEffect(() => {
    if (!account) return;
    let alive = true;
    syncJournal().then(() => { if (alive) setSynced(true); })
      .catch(() => { if (alive) setError(j.syncFailed); });
    return () => { alive = false; };
  }, [account, j.syncFailed]);

  function update<K extends keyof FormData>(key: K, value: FormData[K]) {
    setForm(previous=>({...previous,[key]:value}));
  }

  function persist(next: ClosedTrade[], message: string) {
    if (decoded.storageError) throw new Error("Stored journal is invalid. Export a backup of the original browser data before making changes.");
    if (next.length > JOURNAL_MAX_TRADES) throw new Error("Maximum " + JOURNAL_MAX_TRADES + " trades per local journal.");
    setError("");
    if (account) {
      // Save to the account first; the browser copy is updated only when the account accepted the change.
      setBusy(true);
      saveJournal(trades, next).then(() => setAlert(message))
        .catch(() => setError(j.accountSaveFailed)).finally(() => setBusy(false));
      return;
    }
    window.localStorage.setItem(JOURNAL_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(UPDATE_EVENT));
    setAlert(message);
  }

  async function importSim() {
    setAlert(""); setError(""); setBusy(true);
    try { setAlert(j.simImported(await importSimulation())); }
    catch { setError(j.accountSaveFailed); }
    finally { setBusy(false); }
  }

  async function importSignals() {
    setAlert(""); setError(""); setBusy(true);
    try { setAlert(j.signalsImported(await importSignalHistory())); }
    catch { setError(j.accountSaveFailed); }
    finally { setBusy(false); }
  }

  function saveTrade(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAlert("");
    try {
      const t = validateClosedTrade({
        id: editingId ?? crypto.randomUUID(),
        symbol: form.symbol,
        direction: form.direction,
        quantity: Number(form.quantity),
        entry: Number(form.entry),
        exit: Number(form.exit),
        feesUsd: Number(form.feesUsd),
        riskUsd: form.riskUsd.trim() ? Number(form.riskUsd) : null,
        openedAt: parseInputTime(form.openedAt),
        closedAt: parseInputTime(form.closedAt),
        notes: form.notes,
      });
      if (!form.quantity.trim() || !form.entry.trim() || !form.exit.trim() || !form.feesUsd.trim()) {
        throw new Error("Enter quantity, entry, exit, and fees.");
      }
      const existing = trades.some(previous=>previous.id===t.id);
      const next = existing ? trades.map(previous=>previous.id===t.id?t:previous) : [...trades,t];
      persist(next, existing ? "Closed trade updated." : "Closed trade saved.");
      setEditingId(null);
      setForm(blankForm());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Trade could not be saved.");
    }
  }

  function edit(t: ClosedTrade) {
    setEditingId(t.id);
    setForm({
      symbol:t.symbol,direction:t.direction,
      quantity:String(t.quantity),entry:String(t.entry),exit:String(t.exit),
      feesUsd:String(t.feesUsd), riskUsd:t.riskUsd==null?"":String(t.riskUsd),
      openedAt:toInputTime(t.openedAt),closedAt:toInputTime(t.closedAt),notes:t.notes,
    });
    setError("");
    setAlert("Editing " + t.symbol + " trade. Update the form and save.");
    window.scrollTo({top:0,behavior:"smooth"});
  }

  function remove(t: ClosedTrade) {
    if (!window.confirm("Permanently remove this " + t.symbol + " journal entry from this browser?")) return;
    try {
      persist(trades.filter(x=>x.id!==t.id),"Journal trade deleted.");
      if(editingId===t.id) {setEditingId(null);setForm(blankForm());}
    } catch(cause) {setError(cause instanceof Error?cause.message:"Unable to delete trade.");}
  }

  function download(csv: string, filename: string) {
    const url = URL.createObjectURL(new Blob([csv], {type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");
    a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();
    window.setTimeout(()=>URL.revokeObjectURL(url),30_000);
  }

  async function importFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file=event.target.files?.[0];
    event.target.value="";
    if(!file) return;
    setAlert("");setError("");
    try {
      if(file.size>1_500_000)throw new Error("File exceeds 1.5 MB.");
      const incoming=importJournalCsv(await file.text());
      const known=new Set(trades.map(t=>t.id));
      const fresh=incoming.filter(t=>!known.has(t.id));
      persist([...trades,...fresh],
        "Imported " + fresh.length + " closed trades; skipped " + (incoming.length-fresh.length) + " existing IDs.");
    }catch(cause){setError(cause instanceof Error?cause.message:"CSV import failed. No changes were saved.");}
  }

  const visible=scoped.filter(t=>symbolFilter==="ALL"||t.symbol===symbolFilter)
    .sort((a,b)=>b.closedAt.localeCompare(a.closedAt)||b.id.localeCompare(a.id));
  const displayed=showAll?visible:visible.slice(0,25);
  const inputNotes = "Enter completed trades only. Crypto quantity = base units, Forex = currency units, Gold = ounces. Values are USD/USDT-equivalent, not a multi-currency conversion.";

  return <main className="min-w-0 font-sans text-[#8fe3fb]">
    <header className="sticky top-14 z-30 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] px-4 py-3 text-[var(--ha-ink)] backdrop-blur-xl lg:top-0 lg:px-6">
      <h1 className="text-[18px] font-semibold tracking-tight">{j.title}</h1>
      <p className="text-[11px] text-[var(--ha-faint)]">{j.subtitle}</p>
    </header>
    <div className="mx-auto max-w-[1420px] space-y-4 px-3 py-4 md:px-4 md:py-5 lg:px-6">
      <p className="flex items-start gap-2 text-[11px] leading-5 text-[var(--ha-faint)]">
        <ShieldAlert size={14} className="mt-0.5 shrink-0 text-[var(--ha-cyan)]"/>
        {account ? (synced ? j.accountNote : j.syncing) : j.localNote}
      </p>

      {decoded.storageError && <div role="alert" className="rounded border border-[#1d4a66] bg-[#0d2638] p-3 text-[12px] text-[#ff9fa7]">Stored journal cannot be loaded: {decoded.storageError}. Data was not overwritten.</div>}
      {error && <div role="alert" className="rounded border border-[#1d4a66] bg-[#0d2638] p-3 text-[12px] text-[#ff9fa7]">{error}</div>}
      {alert && <div role="status" className="rounded border border-[#14364d] bg-[#0a1e2d] p-3 text-[12px] text-[#8fe6bd]">{alert}</div>}

      <div className="ha-seg" role="group" aria-label={j.scopeLabel}>
        {(["all", "real", "sim"] as const).map(k => <button key={k} type="button" aria-pressed={scope === k} onClick={() => { setScope(k); setShowAll(false); }}>{j.scope[k]}</button>)}
      </div>
      {scope !== "real" && trades.some(isSimulationTrade) && <p className="text-[11px] text-[#f5b544]">{j.simWarning}</p>}
      <div className="grid grid-cols-2 gap-2 md:gap-3 xl:grid-cols-4">
        <SummaryCard label={j.totalClosed} value={String(stats.totalTrades)} note={j.winLoss(stats.wins, stats.losses, stats.breakeven)}/>
        <SummaryCard label={j.netPnl} value={usd(stats.netPnlUsdEquivalent)} note={j.netHint}
          color={stats.netPnlUsdEquivalent>=0?"text-[#1fc47f]":"text-[#f0505c]"}/>
        <SummaryCard label={j.winRate} value={stats.winRatePercent===null?"—":stats.winRatePercent.toFixed(1)+"%"} note={j.winHint}/>
        <SummaryCard label={j.profitFactor} value={stats.profitFactor===null?"—":stats.profitFactor===Infinity?"∞":stats.profitFactor.toFixed(2)} note={j.pfHint}/>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:gap-3">
        <SummaryCard label={j.maxDd} value={usd(stats.maxRealizedDrawdownUsd)} note={j.maxDdHint} color="text-[#ff9fa7]"/>
        <SummaryCard label={j.fees} value={usd(stats.totalFeesUsd)} note={j.feesHint}/>
        <SummaryCard label={j.avgR} value={stats.averageR===null?"—":stats.averageR.toFixed(2)+"R"} note={j.avgRHint(stats.rSamples)}/>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(300px,.9fr)_minmax(0,1.25fr)]">
        <section className={panel}>
          <div className="mb-4 flex items-center justify-between border-b border-[#14364d] pb-3">
            <h2 className="flex items-center gap-2 text-[14px] font-bold"><Plus size={16} className="text-[#22c8f5]"/>{editingId?"Edit closed trade":"Add closed trade"}</h2>
            {editingId && <button type="button" onClick={()=>{setEditingId(null);setForm(blankForm());setAlert("");}} className="inline-flex items-center gap-1 text-[11px] text-[#8eb2c5]"><X size={13}/> Cancel edit</button>}
          </div>
          <p className="mb-3 text-[10px] leading-5 text-[#8eb2c5]">{inputNotes}</p>
          <form onSubmit={saveTrade} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5"><span className="text-[11px] font-semibold text-[#8eb2c5]">Instrument</span>
                <select value={form.symbol} onChange={e=>update("symbol",e.target.value as JournalSymbol)}
                  className="rounded-lg border border-[#14364d] bg-[#071723] px-3 py-2 text-[12px]">
                  {order.map(id=><option key={id} value={id}>{id} · {getInstrument(id).name}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1.5"><span className="text-[11px] font-semibold text-[#8eb2c5]">Trade direction</span>
                <select value={form.direction} onChange={e=>update("direction",e.target.value as JournalDirection)}
                  className="rounded-lg border border-[#14364d] bg-[#071723] px-3 py-2 text-[12px]">
                  <option value="LONG">LONG / Buy</option><option value="SHORT">SHORT / Sell</option>
                </select>
              </label>
              <Field name="Quantity / Units" value={form.quantity} update={v=>update("quantity",v)} hint={form.symbol==="XAUUSD"?"Troy ounces":getInstrument(form.symbol).market==="forex"?"Base currency units":"Coin/base asset units"}/>
              <Field name="Entry price" value={form.entry} update={v=>update("entry",v)}/>
              <Field name="Exit price" value={form.exit} update={v=>update("exit",v)}/>
              <Field name="Total fees in USD equivalent" value={form.feesUsd} update={v=>update("feesUsd",v)}/>
              <Field name="Initial risk USD (optional)" value={form.riskUsd} update={v=>update("riskUsd",v)} hint="For average R calculation; not estimated automatically"/>
              <Field name="Opened at" kind="datetime-local" value={form.openedAt} update={v=>update("openedAt",v)}/>
              <Field name="Closed at" kind="datetime-local" value={form.closedAt} update={v=>update("closedAt",v)}/>
              <button type="button" onClick={()=>update("closedAt", dateInputValue())}
                className="self-end rounded border border-[#14364d] px-3 py-2 text-[11px] text-[#8eb2c5] hover:bg-[#0a2647]">Set close time to now</button>
            </div>
            <label className="flex flex-col gap-1.5"><span className="text-[11px] font-semibold text-[#8eb2c5]">Trade notes (optional, up to 500 characters)</span>
              <textarea rows={3} maxLength={500} value={form.notes} onChange={e=>update("notes",e.target.value)}
                placeholder="Setup, mistakes, observation..."
                className="rounded-lg border border-[#14364d] bg-[#071723] p-3 text-[12px] outline-none focus:border-[#22c8f5]"/>
            </label>
            <button disabled={Boolean(decoded.storageError)} type="submit" className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-[#1d4a66] bg-[#0d2638] px-4 py-3 text-[12px] font-bold text-white hover:bg-[#22c8f5] disabled:opacity-40">
              <BookOpen size={15}/>{editingId?"Update closed trade":"Save closed trade"}
            </button>
          </form>
        </section>

        <div className="space-y-4">
          <section className={panel}>
            <h2 className="mb-3 flex items-center gap-2 text-[14px] font-bold"><TrendingUp size={17} className="text-[#1fc47f]"/> Realized performance</h2>
            <RealizedPnlChart trades={scoped}/>
          </section>
          <section className={panel}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#14364d] pb-3">
              <h2 className="text-[14px] font-bold">Trade history</h2>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={()=>download(exportJournalCsv(trades),"hiddenalpha-v2-journal.csv")}
                  className="inline-flex items-center gap-1 rounded border border-[#1d4a66] px-3 py-1.5 text-[11px] text-[#8fe3fb]"><Download size={13}/> Export CSV</button>
                {account && <button type="button" onClick={()=>void importSim()} disabled={busy || !synced}
                  className="inline-flex items-center gap-1 rounded border border-[#f5b544]/50 px-3 py-1.5 text-[11px] text-[#f5b544] disabled:opacity-40"><FlaskConical size={13}/> {j.importSim}</button>}
                {account && <button type="button" onClick={()=>void importSignals()} disabled={busy || !synced}
                  className="inline-flex items-center gap-1 rounded border border-[#1d4a66] px-3 py-1.5 text-[11px] text-[#8fe3fb] disabled:opacity-40">{busy ? <Loader2 size={13} className="animate-spin"/> : <History size={13}/>} {j.importSignals}</button>}
                <button type="button" onClick={()=>fileRef.current?.click()} disabled={Boolean(decoded.storageError)}
                  className="inline-flex items-center gap-1 rounded border border-[#1d4a66] px-3 py-1.5 text-[11px] text-[#8fe3fb] disabled:opacity-40"><FileUp size={13}/> Import CSV</button>
                <input type="file" hidden ref={fileRef} accept=".csv,text/csv" onChange={importFile}/>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[10px] text-[#8eb2c5]">Strict Hidden Alpha CSV format. Export an empty template first to see the columns.</p>
              <select aria-label="Filter trades by symbol" value={symbolFilter} onChange={e=>{setSymbolFilter(e.target.value);setShowAll(false);}}
                className="rounded border border-[#14364d] bg-[#071723] px-2 py-1.5 text-[11px]">
                <option value="ALL">All instruments</option>
                {[...new Set([...order, ...trades.map(t=>t.symbol)])].map(id=><option key={id} value={id}>{id}</option>)}
              </select>
            </div>
            <div className="mt-3 overflow-x-auto">
              <table className="min-w-full whitespace-nowrap text-[11px]">
                <thead className="border-b border-[#14364d] text-left text-[#8eb2c5]">
                  <tr><th className="px-2 py-3">Closed</th><th className="px-2 py-3">Market</th><th className="px-2 py-3">Side</th><th className="px-2 py-3">Qty</th><th className="px-2 py-3">Net P&L</th><th className="px-2 py-3 text-right">Actions</th></tr>
                </thead>
                <tbody>
                  {displayed.map(t=>{
                    const pnl=tradeNetPnl(t);
                    return <tr key={t.id} className="border-b border-[#0f2a3d]">
                      <td className="px-2 py-3 text-[#8eb2c5]">{new Date(t.closedAt).toLocaleDateString()}</td>
                      <td className="px-2 py-3"><span className="inline-flex items-center gap-1"><AssetBadge id={t.symbol as SymbolKey} small/>{t.symbol}{isSimulationTrade(t) && <span className="rounded border border-[#f5b544]/60 px-1 text-[9px] font-bold text-[#f5b544]">SIM</span>}</span></td>
                      <td className="px-2 py-3">{t.direction}</td>
                      <td className="px-2 py-3">{number(t.quantity)}</td>
                      <td className={"px-2 py-3 font-semibold "+(pnl>=0?"text-[#1fc47f]":"text-[#f0505c]")}>{usd(pnl)}</td>
                      <td className="px-2 py-3"><div className="flex justify-end gap-2">
                        <button type="button" aria-label={"Edit "+t.symbol+" trade"} onClick={()=>edit(t)} className="rounded p-2 text-[#22c8f5] hover:bg-[#0d2638]"><Pencil size={13}/></button>
                        <button type="button" aria-label={"Delete "+t.symbol+" trade"} onClick={()=>remove(t)} className="rounded p-2 text-[#ff9fa7] hover:bg-[#0d2638]"><Trash2 size={13}/></button>
                      </div></td>
                    </tr>;
                  })}
                  {!displayed.length && <tr><td colSpan={6} className="py-9 text-center text-[#8eb2c5]">No closed trades saved for this filter.</td></tr>}
                </tbody>
              </table>
            </div>
            {visible.length>25 && <button type="button" onClick={()=>setShowAll(value=>!value)} className="mt-3 text-[11px] text-[#22c8f5]">{showAll?"Show first 25":"Show all "+visible.length+" trades"}</button>}
            <p className="mt-3 flex items-start gap-2 text-[10px] leading-5 text-[#8eb2c5]">
              <Info size={14} className="mt-0.5 shrink-0"/>Closed, linear trades only. No partial fills, deposits, transfers, funding, FX conversion or live broker verification. CSV import does not overwrite existing trade IDs. Reported win rate and drawdown describe recorded closed trades, not your entire account.
            </p>
          </section>
        </div>
      </div>
    </div>
  </main>;
}
