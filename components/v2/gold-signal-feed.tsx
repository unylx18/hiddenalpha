"use client";
import { useCallback, useEffect, useState } from "react";
import { RefreshCw, ShieldCheck, Activity, CircleDot, Clock3 } from "lucide-react";
import { GOLD_TFS,GOLD_STRATEGIES,filterGoldRows,goldTrialStats,type GoldTF,type GoldFeed } from "@/lib/trading/v2/gold-feed";
type Filter="All"|"Active"|"Closed"|"Indeterminate";
const filters:Filter[]=["All","Active","Closed","Indeterminate"];
const price=(v:number)=>v.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const stamp=(v:number|string|null)=>v===null?"—":new Date(v).toLocaleString("id-ID",{timeZone:"Asia/Jakarta",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",hour12:false});
const r=(v:number|null)=>v===null?"—":(v>0?"+":"")+v.toFixed(2)+"R";
export default function GoldSignalFeed(){
 const [tf,setTF]=useState<GoldTF>("All");
 const [filter,setFilter]=useState<Filter>("All");
 const [feed,setFeed]=useState<GoldFeed|null>(null);
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const [token,setToken]=useState<string|null>(null);
 const [tokenBusy,setTokenBusy]=useState(false);
 const [tokenError,setTokenError]=useState("");
 const [ledgerToken,setLedgerToken]=useState<string|null>(null);
 async function startPaper(){
  if(tokenBusy||!window.confirm("Create a separate paper ledger credential and start a 30-day experimental H1/H4 trial window? No broker orders will be sent. Copy the token into Cloudflare as GOLD_LEDGER_TOKEN."))return;
  setTokenBusy(true);setTokenError("");
  try{const res=await fetch("/api/v2/gold-signals/collector-token",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({confirm:"START_GOLD_PAPER_TRIAL"})});const body=await res.json();if(!res.ok||body.success!==true||typeof body.token!=="string")throw Error(body.error||"Provisioning failed");setLedgerToken(body.token);void reload();}catch(e){setTokenError(e instanceof Error?e.message:"Provisioning failed");}finally{setTokenBusy(false);}
 }
 async function provision(){
  if(tokenBusy||!window.confirm("Create a scoped collector token? It will be shown only once. Paste it into the Cloudflare Worker secret GOLD_COLLECTOR_TOKEN."))return;
  setTokenBusy(true);setTokenError("");
  try{const res=await fetch("/api/v2/gold-signals/collector-token",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({confirm:"CREATE_GOLD_COLLECTOR_TOKEN"})});const body=await res.json();if(!res.ok||body.success!==true||typeof body.token!=="string")throw Error(body.error||"Provisioning failed");setToken(body.token);void reload();}catch(e){setTokenError(e instanceof Error?e.message:"Provisioning failed");}finally{setTokenBusy(false);}
 }
 const reload=useCallback(async(signal?:AbortSignal)=>{
  setBusy(true);setError("");
  try{
   const res=await fetch("/api/v2/gold-signals",{cache:"no-store",signal});
   const body=await res.json();
   if(!res.ok||body.success!==true)throw Error(body.error||"Gold feed unavailable");
   if(!signal?.aborted)setFeed(body);
  }catch(e){if(!signal?.aborted){setFeed(null);setError(e instanceof Error?e.message:"Gold feed unavailable");}}
  finally{if(!signal?.aborted)setBusy(false);}
 },[]);
 useEffect(()=>{
  const abort=new AbortController();
  const first=window.setTimeout(()=>void reload(abort.signal),0);
  const interval=window.setInterval(()=>{if(!document.hidden)void reload(abort.signal);},60000);
  return ()=>{abort.abort();window.clearTimeout(first);window.clearInterval(interval);};
 },[reload]);
 const items=feed?.items??[], selected=filterGoldRows(items,tf,"All"),rows=filterGoldRows(items,tf,filter);
 const stats=goldTrialStats(selected),ledgerReady=feed?.ledger==="available";
 const quote=feed?.provider.quote,calendar=feed?.provider.calendar;
 return <main className="min-w-0">
  <header className="flex items-center gap-3 border-b border-[var(--ha-line)] px-4 py-3 lg:px-6">
   <div className="min-w-0"><h1 className="text-[18px] font-semibold tracking-tight">Gold Signals</h1><p className="text-[11px] text-[var(--ha-faint)]">XAU/USD · Experimental forward test</p></div>
   <button type="button" disabled={busy} onClick={()=>void reload()} aria-label="Refresh Gold signals" className="ml-auto rounded-lg border border-[var(--ha-line)] p-2 text-[var(--ha-muted)] hover:text-[var(--ha-ink)] disabled:opacity-50"><RefreshCw size={15} className={busy?"animate-spin":""}/></button>
  </header>
  <nav aria-label="Gold timeframe" className="ha-no-scrollbar flex gap-1 overflow-x-auto border-b border-[var(--ha-line)] px-3 lg:px-6">
   {GOLD_TFS.map(t=><button key={t} type="button" aria-pressed={tf===t} onClick={()=>setTF(t)} className={"shrink-0 border-b-2 px-4 py-2.5 text-[13px] font-semibold "+(tf===t?"border-[var(--ha-cyan)] text-[var(--ha-ink)]":"border-transparent text-[var(--ha-faint)] hover:text-[var(--ha-muted)]")}>{t}</button>)}
  </nav>
  <div className="mx-auto max-w-[1400px] space-y-4 px-3 py-4 md:px-4 md:py-5 lg:px-6">
   <section className="rounded-2xl border border-[var(--ha-line-strong)] bg-[radial-gradient(120%_140%_at_0%_0%,rgba(34,200,245,.12),transparent_55%),var(--ha-surface)] p-4 md:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">Gold forward test</p><h2 className="mt-1 text-[25px] font-bold tracking-tight">XAUUSD <span className="ml-1 text-[13px] font-medium text-[var(--ha-muted)]">{tf==="All"?"All timeframes":tf}</span></h2></div>
    <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--ha-line-strong)] px-2 py-1 text-[11px] font-semibold text-[var(--ha-warn)]"><CircleDot size={12}/>{feed?.trialControl?.enabled?"Paper trial configured":"Paper trial not started"}</span></div>
    <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[var(--ha-line)] pt-4 sm:grid-cols-4">
     {([{name:"Active",value:ledgerReady?String(stats.active):"—"},{name:"Closed",value:ledgerReady?String(stats.closed):"—"},{name:"Win rate",value:stats.winRate===null?"—":stats.winRate.toFixed(1)+"%"},{name:"Net result",value:r(stats.netR)}]).map(x=><div key={x.name}><p className="text-[10px] uppercase tracking-[.12em] text-[var(--ha-faint)]">{x.name}</p><p className="mt-1 text-xl font-bold tabular-nums">{x.value}</p></div>)}
    </div>
    <p className="mt-3 flex items-center gap-1.5 text-[11px] text-[var(--ha-faint)]"><Clock3 size={12}/>{feed?.trialControl?.enabled?"30-day trial window configured · Entries require runtime gates":"30-day evaluation not started"} · Simulated signals only</p>
   </section>
   <section className="ha-panel p-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2 text-[13px] font-semibold"><Activity size={15} className="text-[var(--ha-cyan)]"/>Data & readiness</div><span className="text-[11px] tabular-nums text-[var(--ha-faint)]">{feed?"Checked "+stamp(feed.checkedAt)+" WIB":busy?"Checking…":"Not checked"}</span></div>
    <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
     {[{name:"Market data",value:quote==="fresh"?"Quote fresh":quote==="stale"?"Quote delayed":quote==="unavailable"?"Unavailable":"Not checked",good:quote==="fresh"},{name:"US calendar",value:calendar==="reachable"?"Reachable ("+feed?.provider.calendarCount+")":calendar==="unavailable"?"Unavailable":"Not checked",good:calendar==="reachable"},{name:"Collector",value:feed?.collector==="connected"?"Connected · fresh M1":feed?.collector==="stale"?"Heartbeat / candle delayed":feed?.collector==="disconnected"?"Disconnected":"Runtime unverified",good:feed?.collector==="connected"},{name:"News protection",value:"Not cleared",good:false}].map(x=><div key={x.name}><p className="text-[11px] text-[var(--ha-faint)]">{x.name}</p><p className={"mt-0.5 text-[12px] font-semibold "+(x.good?"text-[var(--ha-bull)]":"text-[var(--ha-muted)]")}>{x.value}</p></div>)}
    </div>
    {feed?.runtime&&<div className="mt-3 grid grid-cols-2 gap-3 border-t border-[var(--ha-line)] pt-3 md:grid-cols-4">{[{name:"Latest M1 (WIB)",value:stamp(feed.runtime.m1Close)},{name:"H1 warm-up",value:feed.runtime.h1Bars+" / 53"},{name:"H4 warm-up",value:feed.runtime.h4Bars+" / 74"},{name:"D1 warm-up",value:feed.runtime.d1Bars+" / 53"}].map(x=><div key={x.name}><p className="text-[11px] text-[var(--ha-faint)]">{x.name}</p><p className="mt-1 font-semibold tabular-nums">{x.value}</p></div>)}</div>}
    <p className="mt-3 flex items-start gap-2 text-[11px] leading-5 text-[var(--ha-faint)]"><ShieldCheck size={14} className="mt-0.5 shrink-0"/>A REST connection is not proof of continuous collector coverage. Entries stay blocked until warm-up, calendar coverage, and executable tick tracking are verified. Original paired model remains disabled. The H1/H4 midpoint paper model uses separate historical context and actual observed execution quotes. Scheduled-news protection is limited and expires.</p>
   </section>
   {(feed?.canProvision||token)&&<section className="ha-panel p-4"><h2 className="text-[13px] font-semibold">Collector setup · Admin only</h2><p className="mt-1 text-[11px] text-[var(--ha-faint)]">Create one scoped heartbeat token, then add it as an encrypted runtime secret named GOLD_COLLECTOR_TOKEN in Cloudflare. It cannot publish signals or access other database data.</p>{!feed?.tokenProvisioned&&!token&&<button type="button" disabled={tokenBusy} onClick={()=>void provision()} className="mt-3 rounded-lg border border-[var(--ha-line-strong)] px-3 py-2 text-[12px] font-semibold text-[var(--ha-cyan)]">{tokenBusy?"Creating…":"Create collector token"}</button>}{feed?.tokenProvisioned&&!token&&<p className="mt-2 text-[12px] text-[var(--ha-muted)]">Token provisioned. No plaintext token is stored.</p>}{token&&<div className="mt-3 space-y-2"><input aria-label="Collector token" readOnly type="password" value={token} className="w-full rounded-lg border border-[var(--ha-line)] bg-transparent p-2 text-[12px]"/><div className="flex gap-2"><button type="button" onClick={()=>void navigator.clipboard.writeText(token).catch(()=>setTokenError("Clipboard unavailable; select and copy the token field."))} className="rounded-lg border border-[var(--ha-line)] px-3 py-2 text-[12px]">Copy token</button><button type="button" onClick={()=>setToken(null)} className="rounded-lg border border-[var(--ha-line)] px-3 py-2 text-[12px]">Dismiss forever</button></div><p className="text-[11px] text-[var(--ha-warn)]">Save the secret before dismissing. It cannot be recovered.</p></div>}{tokenError&&<p className="mt-2 text-[12px] text-[var(--ha-bear)]">{tokenError}</p>}</section>}
   {(feed?.canProvision||ledgerToken)&&<section className="ha-panel p-4"><h2 className="text-[13px] font-semibold">H1/H4 paper trial · Admin only</h2><p className="mt-1 text-[11px] text-[var(--ha-faint)]">Experimental midpoint model, not the original paired-data strategy. No broker orders. Entries remain conditional on fresh quotes, scheduled-news checks, trial authorization and ledger health.</p>{!feed?.trialControl?.enabled&&!feed?.trialControl?.trialStart&&!ledgerToken&&<button type="button" disabled={tokenBusy||!feed?.trialControl} onClick={()=>void startPaper()} className="mt-3 rounded-lg border border-[var(--ha-line-strong)] px-3 py-2 text-[12px] font-semibold text-[var(--ha-cyan)]">Create paper ledger token</button>}{feed?.trialControl?.trialStart&&<p className="mt-2 text-[12px] text-[var(--ha-muted)]">Trial window: {stamp(feed.trialControl.trialStart)} – {stamp(feed.trialControl.trialEnd)} WIB. A configured window does not prove worker admission.</p>}{ledgerToken&&<div className="mt-3 space-y-2"><input aria-label="Paper ledger token" readOnly type="password" value={ledgerToken} className="w-full rounded-lg border border-[var(--ha-line)] bg-transparent p-2 text-[12px]"/><div className="flex gap-2"><button type="button" onClick={()=>void navigator.clipboard.writeText(ledgerToken).catch(()=>setTokenError("Clipboard unavailable; select and copy the token field."))} className="rounded-lg border border-[var(--ha-line)] px-3 py-2 text-[12px]">Copy token</button><button type="button" onClick={()=>setLedgerToken(null)} className="rounded-lg border border-[var(--ha-line)] px-3 py-2 text-[12px]">Dismiss forever</button></div><p className="text-[11px] text-[var(--ha-warn)]">Paste as a new encrypted Cloudflare Worker secret GOLD_LEDGER_TOKEN, then Deploy. This token cannot be recovered.</p></div>}{tokenError&&<p className="mt-2 text-[12px] text-[var(--ha-bear)]">{tokenError}</p>}</section>}
   <section className="ha-panel overflow-hidden">
    <div className="flex flex-wrap items-center gap-2 border-b border-[var(--ha-line)] px-4 py-3"><div className="ha-seg">{filters.map(f=><button key={f} type="button" aria-pressed={filter===f} onClick={()=>setFilter(f)}>{f}</button>)}</div><span className="ml-auto text-[11px] text-[var(--ha-faint)]">{ledgerReady?rows.length+" signals":feed?.ledger==="unavailable"?"Ledger unavailable":"Ledger not connected"}</span></div>
    <div className="overflow-x-auto"><table className="w-full min-w-[830px] text-left text-[13px]"><thead className="text-[11px] uppercase tracking-[.12em] text-[var(--ha-faint)]"><tr className="border-b border-[var(--ha-line)]">{["Time (WIB)","Strategy","Side","Entry","Target","Stop","Status","Result"].map(h=><th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead><tbody>{rows.map(s=><tr key={s.id} className="border-b border-[var(--ha-line)]"><td className="px-4 py-3 tabular-nums">{stamp(s.at)}</td><td className="px-4 py-3">{GOLD_STRATEGIES[s.strategy].tf} · {GOLD_STRATEGIES[s.strategy].name}{s.model==="gold-native-mid-paper-v1"&&<span className="ml-2 text-[10px] text-[var(--ha-muted)]">Paper · Mid</span>}</td><td className={"px-4 py-3 font-bold "+(s.side==="LONG"?"text-[var(--ha-bull)]":"text-[var(--ha-bear)]")}>{s.side}</td><td className="px-4 py-3 tabular-nums">{price(s.entry)}</td><td className="px-4 py-3 tabular-nums text-[var(--ha-bull)]">{price(s.target)}</td><td className="px-4 py-3 tabular-nums text-[var(--ha-bear)]">{price(s.stop)}</td><td className="px-4 py-3">{s.status}</td><td className="px-4 py-3 tabular-nums">{r(s.netR)}</td></tr>)}</tbody></table></div>
    {!rows.length&&<div className="px-4 py-12 text-center"><p className="text-[14px] font-medium">{error?"Gold feed unavailable":busy&&!feed?"Checking provider…":!ledgerReady?"Signal publishing not active":"No signals in this view"}</p><p className="mx-auto mt-1 max-w-md text-[12px] leading-5 text-[var(--ha-faint)]">{error||(!ledgerReady?"This preview connects to the real provider health check. The production signal ledger is not connected yet. No example trades or historical returns are shown as live results.":"The database is connected. No simulated trades match this view. Entries require all paper admission gates.")}</p></div>}
   </section>
   <section className="ha-panel p-4"><h2 className="text-[13px] font-semibold">Strategies</h2><div className="mt-2 divide-y divide-[var(--ha-line)]">{Object.entries(GOLD_STRATEGIES).filter(([,s])=>tf==="All"||s.tf===tf).map(([key,s])=><div key={key} className="flex items-center gap-3 py-3"><span className="w-10 rounded-md border border-[var(--ha-line)] py-1 text-center text-[11px] font-semibold">{s.tf}</span><span className="text-[13px] font-medium">{s.name}</span><span className="ml-auto text-right text-[11px] text-[var(--ha-muted)]">{s.tf==="H4"||s.tf==="H1"?"Experimental midpoint paper":"Original paired model disabled"}</span></div>)}</div></section>
   <p className="text-[11px] leading-5 text-[var(--ha-faint)]">Experimental simulated signals · Not financial advice.</p>
  </div>
 </main>;
}
