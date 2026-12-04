"use client";
import { useCallback,useEffect,useState } from "react";
import { CalendarDays, RefreshCw, ShieldCheck, FlaskConical } from "lucide-react";
import type { Calendar } from "@/lib/trading/v2/fx-research";
type Setup={symbol:string;market:string;decimals:number;status:string;reason:string;side?:string;entry?:number;stop?:number;target?:number;at?:string;gate:{allowed:boolean;reason:string}};
type Snapshot={calendar:Calendar;setups:Setup[];asOf:string};
const fmt=(v:string)=>new Date(v).toLocaleString("id-ID",{timeZone:"Asia/Jakarta",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",hour12:false})+" WIB";
const labels:Record<string,string>={candidate:"Research candidate",blocked:"Blocked",no_setup:"No setup",unavailable:"Data unavailable"};
export default function FxResearchPanel({market}:{market:"forex"|"gold"|"calendar"}){
  const [data,setData]=useState<Snapshot|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [impact,setImpact]=useState("3");
  const reload=useCallback(async()=>{
    setLoading(true);setError("");
    try{const res=await fetch("/api/v2/fx-research",{cache:"no-store"});if(!res.ok)throw Error();setData(await res.json());}
    catch{setData(null);setError("Data research tidak dapat dimuat.");}
    finally{setLoading(false);}
  },[]);
  useEffect(()=>{const t=window.setTimeout(()=>void reload(),0);return()=>window.clearTimeout(t);},[reload]);
  const cal=data?.calendar;
  const events=(cal?.events??[]).filter(e=>impact==="all"||e.impact>=Number(impact));
  const setups=(data?.setups??[]).filter(s=>s.market===market);
  return <div className="space-y-4">
    <section className="ha-panel p-4">
      <div className="flex items-center gap-3"><FlaskConical size={20} className="text-[var(--ha-cyan)]"/><div className="min-w-0 flex-1"><h2 className="font-semibold">{market==="calendar"?"Economic Calendar":market==="gold"?"Gold Research":"Forex Research"}</h2><p className="text-[11px] text-[var(--ha-muted)]">Research only · bukan signal live atau eksekusi otomatis</p></div><button type="button" disabled={loading} onClick={()=>void reload()} aria-label="Muat ulang" className="rounded-lg border border-[var(--ha-line)] p-2"><RefreshCw size={16} className={loading?"animate-spin":""}/></button></div>
      {data&&<p className="mt-2 text-[11px] text-[var(--ha-faint)]">Snapshot {fmt(data.asOf)}</p>}
      {error&&<p className="mt-3 text-[13px] text-[var(--ha-warn)]">{error}</p>}
      {loading&&!data&&<p className="mt-3 text-[13px] text-[var(--ha-muted)]">Memuat…</p>}
    </section>
    {market!=="calendar"&&<section className="grid gap-3 md:grid-cols-2">{setups.map(s=><article key={s.symbol} className="ha-panel p-4">
      <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">{s.symbol}</h3><span className="text-[11px] text-[var(--ha-muted)]">{labels[s.status]??s.status}</span></div>
      <p className="mt-1 text-[11px] text-[var(--ha-faint)]">OANDA Practice · M15 · {s.side??"—"}</p>
      {s.status==="candidate"&&<div className="mt-3 grid grid-cols-3 gap-2">{([["Entry",s.entry],["Stop",s.stop],["Target",s.target]] as const).map(([k,v])=><div key={k} className="rounded-lg bg-[var(--ha-raised)] p-2"><div className="text-[10px] text-[var(--ha-faint)]">{k}</div><div className="text-[13px] font-semibold tabular-nums">{v?.toFixed(s.decimals)??"—"}</div></div>)}</div>}
      <p className="mt-2 text-[12px] text-[var(--ha-muted)]">{s.reason}</p>
      <div className="mt-2 flex items-center gap-1.5 text-[11px] text-[var(--ha-warn)]"><ShieldCheck size={13}/>{s.gate.reason}</div>
      {s.at&&<p className="mt-1 text-[11px] text-[var(--ha-faint)]">Candle close {fmt(s.at)}</p>}
    </article>)}</section>}
    <section className="ha-panel p-4">
      <div className="flex flex-wrap items-center gap-2"><CalendarDays size={18} className="text-[var(--ha-cyan)]"/><h3 className="font-semibold">Economic Calendar</h3><select aria-label="Filter impact" value={impact} onChange={e=>setImpact(e.target.value)} className="ml-auto rounded-md border border-[var(--ha-line)] bg-[var(--ha-surface)] px-2 py-1 text-[12px]"><option value="3">High impact</option><option value="2">Medium & high</option><option value="all">All impact</option></select></div>
      <p className="mt-2 text-[11px] text-[var(--ha-faint)]">USD · EUR · GBP · JPY · 7 hari ke depan · WIB</p>
      {cal&&<p className="mt-1 text-[11px] text-[var(--ha-faint)]">Source: {cal.source}{cal.fetchedAt?` · ${fmt(cal.fetchedAt)}`:" · jadwal referensi, bukan live"}</p>}
      {cal?.status!=="available"&&<div className="mt-3 rounded-lg border border-[var(--ha-line)] p-3 text-[12px] text-[var(--ha-warn)]">Calendar belum lengkap atau belum live. News protection menahan kandidat baru. Impact untuk jadwal referensi adalah klasifikasi Hidden Alpha. <a href="https://www.bls.gov/schedule/" target="_blank" rel="noreferrer" className="underline">Jadwal resmi CPI / NFP (BLS)</a> · <a href="https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm" target="_blank" rel="noreferrer" className="underline">FOMC</a></div>}
      {cal?.status==="available"&&<p className="mt-2 text-[11px] text-[var(--ha-muted)]">Trading Economics · 30 menit sebelum / sesudah high-impact event · cakupan provider tidak menjamin semua berita.</p>}
      <div className="mt-3 divide-y divide-[var(--ha-line)]">{events.map(e=><article key={e.id} className="py-3"><div className="flex items-center gap-2"><span className="rounded-md bg-[var(--ha-raised)] px-2 py-1 text-[11px] font-semibold">{e.currency}</span><span className="text-[11px] text-[var(--ha-muted)]">{e.tentative?"Tentative · "+fmt(e.at):fmt(e.at)}</span><span className={"ml-auto text-[11px] "+(e.impact===3?"text-[var(--ha-bear)]":"text-[var(--ha-muted)]")}>{["","Low","Medium","High"][e.impact]}</span></div><h4 className="mt-2 text-[13px] font-semibold">{e.name}</h4><div className="mt-1 grid grid-cols-3 gap-2 text-[11px] text-[var(--ha-muted)]">{[["Actual",e.actual],["Forecast",e.forecast],["Previous",e.previous]].map(([k,v])=><div key={k}>{k}<div className="mt-1 font-semibold text-[var(--ha-ink)]">{v??"—"}</div></div>)}</div></article>)}</div>
      {cal?.status==="available"&&!events.length&&<p className="py-4 text-center text-[12px] text-[var(--ha-muted)]">Tidak ada event yang cocok dengan filter.</p>}
    </section>
    <p className="text-center text-[11px] text-[var(--ha-faint)]">Not financial advice. Research candidates are not validated trading signals.</p>
  </div>;
}
