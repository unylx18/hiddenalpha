"use client";

import Link from "next/link";
import {Activity,ArrowUpRight,BookOpen,CircleHelp,Radar,Search,ShieldCheck,Wallet} from "lucide-react";

type FeedState="loading"|"ready"|"unavailable";
export default function TerminalWelcome({onOpenGuide,onFocusSearch,feed}:{
  onOpenGuide:()=>void;
  onFocusSearch:()=>void;
  feed:FeedState;
}){
  return <section aria-label="Market Command Center" className="ha-v2-hero relative overflow-hidden rounded-[18px] border border-[#1d4a66] bg-[#0a1e2d] px-4 py-4 sm:px-5 sm:py-5">
    <div className="ha-v2-hero-grid pointer-events-none absolute inset-0 opacity-70" aria-hidden="true"/>
    <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-[#22c8f5]/15 blur-[90px]" aria-hidden="true"/>
    <div className="pointer-events-none absolute bottom-0 left-1/3 h-[1px] w-1/3 bg-gradient-to-r from-transparent via-[#22c8f5]/50 to-transparent" aria-hidden="true"/>
    <div className="relative flex flex-wrap items-center justify-between gap-4 lg:gap-6">
      <div className="min-w-0 flex-1">
        <div className="mb-2 flex items-center gap-2 text-[9px] font-black uppercase tracking-[.2em] text-[#22c8f5]">
          <span className="flex h-5 w-5 items-center justify-center rounded border border-[#1d4a66] bg-[#0d2638]"><Activity size={12}/></span>
          Hidden Alpha · Trading Workspace
        </div>
        <h1 className="text-[22px] font-black leading-tight tracking-tight text-[#8fe3fb] sm:text-[27px]">
          Market Command Center<span className="text-[#1fc47f]">.</span>
        </h1>
        <p className="mt-2 max-w-[580px] text-[11px] leading-5 text-[#8eb2c5] sm:text-[12px]">
          Your chart, verified market context, and trading routine—one desk. Explore markets without auto-trading or invented performance.
        </p>
      </div>
      <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">
        <Link href="/v2/scanner" className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-[#22c8f5] bg-[#0d2638] px-4 py-2.5 text-[11px] font-bold text-white transition hover:bg-[#22c8f5] focus-visible:outline-2 focus-visible:outline-[#22c8f5] sm:flex-none">
          <Radar size={15}/> Open Scanner <ArrowUpRight size={13}/>
        </Link>
        <button type="button" onClick={onOpenGuide}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-[#1d4a66] bg-[#0a2647]/80 px-4 py-2.5 text-[11px] font-semibold text-[#8fe3fb] transition hover:bg-[#0a2647] focus-visible:outline-2 focus-visible:outline-[#22c8f5] sm:flex-none">
          <CircleHelp size={15}/> Quick tour
        </button>
      </div>
    </div>
    <div className="relative mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[#14364d]/65 pt-3 text-[10px] text-[#8eb2c5]">
      <span className="inline-flex items-center gap-1.5"><ShieldCheck size={13} className="text-[#1fc47f]"/> Read-only terminal</span>
      <span className="inline-flex items-center gap-1.5"><Radar size={13} className="text-[#22c8f5]"/> 12 crypto markets</span>
      <span className="inline-flex items-center gap-1.5"><Wallet size={13} className="text-[#22c8f5]"/> 3 Gold / Forex charts</span>
      <span className="inline-flex items-center gap-1.5">
        <span className={"h-1.5 w-1.5 rounded-full "+(feed==="ready"?"bg-[#1fc47f]":feed==="loading"?"bg-[#f5b942]":"bg-[#8eb2c5]")}/>
        {feed==="ready"?"Bybit snapshots available":feed==="loading"?"Checking market feed":"Market feed unavailable"}
      </span>
      <div className="ml-auto flex items-center gap-3">
        <button type="button" onClick={onFocusSearch} className="inline-flex items-center gap-1.5 font-semibold text-[#22c8f5] hover:text-white"><Search size={12}/> Find market</button>
        <Link href="/v2/journal" className="hidden items-center gap-1.5 font-semibold text-[#22c8f5] hover:text-white sm:inline-flex"><BookOpen size={12}/> Journal</Link>
      </div>
    </div>
  </section>;
}
