"use client";

import Link from "next/link";
import {usePathname} from "next/navigation";
import {useEffect,useRef} from "react";
import {
  BellRing,BookOpen,CalendarClock,Compass,CreditCard,GraduationCap,LayoutDashboard,LogOut,MessageCircle,Newspaper,Radar,ShieldCheck,Telescope,Wallet,X,
} from "lucide-react";
import {Logo as BrandLogo} from "./logo-mark";
import {useAccount} from "@/components/account/account-context";
import {useI18n} from "@/components/i18n/provider";
import {formatAccessLeft, tierLabel} from "@/lib/billing/plans";

function MenuLinks({onNavigate}:{onNavigate?:()=>void}){
  const {t}=useI18n();
  const workspaceLinks=[
    {name:t.nav.radar,href:"/radar",icon:Radar},
    {name:t.nav.terminal,href:"/terminal",icon:LayoutDashboard},
    {name:t.nav.signal,href:"/signals",icon:BellRing},
    {name:t.nav.news,href:"/news",icon:Newspaper},
    {name:t.nav.outlook,href:"/outlook",icon:Telescope},
    {name:t.nav.calendar,href:"/calendar",icon:CalendarClock},
  ];
  const learnLinks=[
    {name:t.nav.guide,href:"/guide",icon:Compass},
    {name:t.nav.analyst,href:"/analyst",icon:MessageCircle},
    {name:t.nav.course,href:"/course",icon:GraduationCap},
  ];
  const toolLinks=[
    {name:t.nav.journal,href:"/journal",icon:BookOpen},
    {name:t.nav.portfolio,href:"/portfolio",icon:Wallet},
    {name:t.nav.risk,href:"/risk",icon:ShieldCheck},
  ];
  const route=usePathname();
  function makeLink({name,href,icon:Icon}:{name:string;href:string;icon:typeof LayoutDashboard}){
    const selected=route===href||route.startsWith(href+"/");
    return <Link key={name} href={href} onClick={onNavigate} aria-current={selected?"page":undefined}
      className={"group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition focus-visible:outline-2 focus-visible:outline-[var(--ha-cyan)] "+
      (selected?"bg-[var(--ha-cyan-soft)] text-[var(--ha-ink)] before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-[var(--ha-cyan)]":
        "text-[var(--ha-muted)] hover:bg-[var(--ha-raised)] hover:text-[var(--ha-ink)]")}>
      <Icon size={17} strokeWidth={1.8} className={"shrink-0 "+(selected?"text-[var(--ha-cyan)]":"text-[var(--ha-faint)] group-hover:text-[var(--ha-ink)]")}/>
      <span className="min-w-0 flex-1 truncate">{name}</span>
    </Link>;
  }
  return <nav aria-label={t.nav.navLabel} className="space-y-6">
    <div>
      <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[.16em] text-[var(--ha-faint)]">{t.nav.markets}</div>
      <div className="space-y-0.5">{workspaceLinks.map(item=>makeLink(item))}</div>
    </div>
    <div>
      <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[.16em] text-[var(--ha-faint)]">{t.nav.research}</div>
      <div className="space-y-0.5">{learnLinks.map(item=>makeLink(item))}</div>
    </div>
    <div>
      <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[.16em] text-[var(--ha-faint)]">{t.nav.tools}</div>
      <div className="space-y-0.5">{toolLinks.map(item=>makeLink(item))}</div>
    </div>
  </nav>;
}
function Logo(){
  return <Link href="/radar" className="flex items-center px-4 py-5"><BrandLogo size={32}/></Link>;
}
function AccountCard({onNavigate}:{onNavigate?:()=>void}){
  const account=useAccount();
  const {t, locale}=useI18n();
  if(!account)return null;
  const a=account.access;
  const label=a.tier==="trial"?t.nav.trial:a.tier==="lifetime"?t.nav.lifetime:a.tier==="none"?t.nav.none:tierLabel(a.tier);
  const left=formatAccessLeft(a, locale);
  const urgent=a.tier==="trial"&&(a.hoursLeft??99)<=6;
  return <div className="mx-3 mb-3 rounded-xl border border-[#14364d] bg-[#0a1e2d] p-3">
    <div className="truncate text-[11px] font-semibold text-[#e9f7ff]" title={account.email}>{account.displayName||account.email}</div>
    <div className="mt-1 flex items-center justify-between gap-2 text-[10px]">
      <span className={urgent?"font-bold text-[#f5b942]":"text-[#8eb2c5]"}>{account.membership === "vvip" ? "VVIP · " : ""}{label}{left?` · ${left}`:""}</span>
    </div>
    {a.tier==="trial"&&<Link href="/billing" onClick={onNavigate} className="mt-2.5 flex items-center justify-center gap-1.5 rounded-lg bg-[#22c8f5] px-3 py-2 text-[11px] font-bold text-[#03121c] hover:brightness-110">
      <CreditCard size={13}/> {t.nav.upgrade}</Link>}
    <div className="mt-2 flex items-center justify-between border-t border-[#14364d] pt-2 text-[10px]">
      <Link href="/account" onClick={onNavigate} className="font-semibold text-[#8eb2c5] hover:text-[#8fe3fb]">{t.nav.accountPlan}</Link>
      <form action="/auth/signout" method="post"><button className="inline-flex items-center gap-1 font-semibold text-[#8eb2c5] hover:text-[#f0505c]"><LogOut size={11}/> {t.nav.logOut}</button></form>
    </div>
  </div>;
}
export function TerminalSidebar(){
  return <aside className="sticky top-0 hidden h-screen w-[232px] shrink-0 flex-col overflow-y-auto border-r border-[var(--ha-line)] bg-[var(--ha-panel-2)] lg:flex">
    <Logo/>
    <div className="flex-1 px-3 py-5"><MenuLinks/></div>
    <AccountCard/>
  </aside>;
}
export function MobileTerminalNav({open,onClose}:{open:boolean;onClose:()=>void;}){
  const {t}=useI18n();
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
    <button type="button" aria-label={t.nav.closeOverlay} onClick={onClose}
      className="absolute inset-0 h-full w-full bg-black/75 backdrop-blur-sm"/>
    <div id="hiddenalpha-v2-mobile-drawer" role="dialog" aria-modal="true" aria-label={t.nav.drawer}
      className="relative flex h-full w-[min(88vw,330px)] flex-col overflow-y-auto border-r border-[#1d4a66] bg-[#071723] shadow-[0_0_50px_rgba(0,0,0,.65)]">
      <div className="flex items-center justify-between border-b border-[#14364d] pr-3">
        <Logo/>
        <button ref={closeRef} type="button" aria-label={t.nav.closeMenu} onClick={onClose}
          className="rounded-lg border border-[#1d4a66] p-2 text-[#8fe3fb] focus-visible:outline-2 focus-visible:outline-[#22c8f5]">
          <X size={18}/>
        </button>
      </div>
      <div className="flex-1 px-3 py-4"><MenuLinks onNavigate={onClose}/></div>
      <AccountCard onNavigate={onClose}/>
    </div>
  </div>;
}
