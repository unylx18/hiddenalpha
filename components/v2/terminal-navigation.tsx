"use client";

import Link from "next/link";
import {usePathname} from "next/navigation";
import {useEffect,useRef} from "react";
import {
  ArrowUpRight,BarChart3,BookOpen,BrainCircuit,ChevronDown,FlaskConical,
  BellRing,LayoutDashboard,Radar,ShieldCheck,Wallet,X,
} from "lucide-react";
import {Mark} from "./brand";

const workspaceLinks=[
  {name:"Dashboard",href:"/v2",icon:LayoutDashboard},
  {name:"Signals",href:"/v2/signals",icon:BellRing},
  {name:"Market Scanner",href:"/v2/scanner",icon:Radar},
  {name:"Trading Journal",href:"/v2/journal",icon:BookOpen},
  {name:"Portfolio",href:"/v2/portfolio",icon:Wallet},
  {name:"Risk Manager",href:"/v2/risk",icon:ShieldCheck},
] as const;
const legacyLinks=[
  {name:"Market Desk",href:"/markets",icon:BarChart3},
  {name:"AI Analysis",href:"/scanner",icon:BrainCircuit},
  // Strategy Lab and Integrations both pointed at /tools; one entry until
  // Integrations has its own page.
  {name:"Strategy Lab & Tools",href:"/tools",icon:FlaskConical},
] as const;

function MenuLinks({onNavigate}:{onNavigate?:()=>void}){
  const route=usePathname();
  function makeLink({name,href,icon:Icon}:{name:string;href:string;icon:typeof LayoutDashboard},legacy=false){
    const selected=route===href;
    return <Link key={name} href={href} onClick={onNavigate} aria-current={selected?"page":undefined}
      className={"group flex items-center gap-3 rounded-[10px] border px-3 py-2.5 text-[11px] font-semibold transition focus-visible:outline-2 focus-visible:outline-[#22c8f5] "+
      (selected?"border-[#1d4a66] bg-[#0d2638] text-[#8fe3fb] shadow-[inset_3px_0_0_#1fc47f,0_0_18px_rgba(30,194,222,.075)]":
        "border-transparent text-[#8eb2c5] hover:border-[#14364d] hover:bg-[#0d2638] hover:text-[#8fe3fb]")}>
      <Icon size={17} strokeWidth={1.8} className={"shrink-0 "+(selected?"text-[#1fc47f]":"text-[#8eb2c5] group-hover:text-[#8fe3fb]")}/>
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {legacy&&<ArrowUpRight size={12} className="shrink-0 opacity-50"/>}
    </Link>;
  }
  return <nav aria-label="Hidden Alpha navigation" className="space-y-5">
    <div>
      <div className="px-3 pb-2 text-[9px] font-black uppercase tracking-[.19em] text-[#8eb2c5]">Workspace</div>
      <div className="space-y-1">{workspaceLinks.map(item=>makeLink(item))}</div>
    </div>
    <details className="group rounded-xl border border-[#14364d] bg-[#0a1e2d]/60">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-3 text-[10px] font-bold text-[#8eb2c5] focus-visible:outline-2 focus-visible:outline-[#22c8f5]">
        <span className="flex-1 uppercase tracking-[.14em]">Legacy tools</span>
        <span className="text-[9px] font-normal text-[#8eb2c5]">4 apps</span>
        <ChevronDown size={13} className="transition group-open:rotate-180"/>
      </summary>
      <div className="space-y-1 border-t border-[#14364d] p-1.5">{legacyLinks.map(item=>makeLink(item,true))}</div>
    </details>
  </nav>;
}
function Logo(){
  return <div className="flex items-center gap-3 border-b border-[#14364d] px-4 py-5">
    <Mark/>
    <div className="min-w-0">
      <strong className="block whitespace-nowrap text-[13px] font-black tracking-tight text-[#8fe3fb]">HIDDEN <span className="text-[#22c8f5]">ALPHA</span></strong>
      <div className="mt-1.5 text-[9px] font-semibold tracking-[.16em] text-[#8eb2c5]">TRADING TERMINAL</div>
    </div>
  </div>;
}
export function TerminalSidebar(){
  return <aside className="sticky top-0 hidden h-screen w-[225px] shrink-0 flex-col overflow-y-auto border-r border-[#14364d] bg-[linear-gradient(180deg,#071723,#071723)] lg:flex">
    <Logo/>
    <div className="flex-1 px-3 py-5"><MenuLinks/></div>
    <div className="mx-3 mb-3 rounded-xl border border-[#14364d] bg-[#0a2647] p-3">
      <div className="mb-1 flex items-center gap-2 text-[10px] font-black tracking-[.07em] text-[#1fc47f]">
        <ShieldCheck size={14}/> YOU STAY IN CONTROL
      </div>
      <p className="text-[10px] leading-[1.65] text-[#8eb2c5]">Every order needs your confirmation. Testnet by default, server-side risk caps.</p>
    </div>
  </aside>;
}
export function MobileTerminalNav({open,onClose}:{open:boolean;onClose:()=>void;}){
  const closeRef=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!open)return;
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const original=document.body.style.overflow;
    document.body.style.overflow="hidden";
    closeRef.current?.focus();
    function onKey(e:KeyboardEvent){
      if(e.key==="Escape"){e.preventDefault();onClose();return;}
      if(e.key!=="Tab")return;
      const modal=document.getElementById("hiddenalpha-v2-mobile-drawer");
      if(!modal)return;
      const nodes=Array.from(modal.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],summary'));
      if(!nodes.length)return;
      const first=nodes[0],last=nodes[nodes.length-1];
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
    }
    window.addEventListener("keydown",onKey);
    return ()=>{
      document.body.style.overflow=original;
      window.removeEventListener("keydown",onKey);
      previous?.focus();
    };
  },[open,onClose]);
  if(!open)return null;
  return <div className="fixed inset-0 z-50 lg:hidden">
    <button type="button" aria-label="Close navigation overlay" onClick={onClose}
      className="absolute inset-0 h-full w-full bg-black/75 backdrop-blur-sm"/>
    <div id="hiddenalpha-v2-mobile-drawer" role="dialog" aria-modal="true" aria-label="Hidden Alpha navigation"
      className="relative flex h-full w-[min(88vw,330px)] flex-col overflow-y-auto border-r border-[#1d4a66] bg-[#071723] shadow-[0_0_50px_rgba(0,0,0,.65)]">
      <div className="flex items-center justify-between border-b border-[#14364d] pr-3">
        <Logo/>
        <button ref={closeRef} type="button" aria-label="Close menu" onClick={onClose}
          className="rounded-lg border border-[#1d4a66] p-2 text-[#8fe3fb] focus-visible:outline-2 focus-visible:outline-[#22c8f5]">
          <X size={18}/>
        </button>
      </div>
      <div className="flex-1 px-3 py-4"><MenuLinks onNavigate={onClose}/></div>
      <p className="border-t border-[#14364d] px-4 py-3 text-[10px] leading-5 text-[#8eb2c5]">
        Portfolio and Journal entries remain on this browser.
      </p>
    </div>
  </div>;
}
