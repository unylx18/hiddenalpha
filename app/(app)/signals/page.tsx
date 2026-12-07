import type { Metadata } from "next";
import Link from "next/link";
import SignalFeedTable from "@/components/v2/signal-feed-table";
import GoldSignalFeed from "@/components/v2/gold-signal-feed";

export const metadata: Metadata = {
  title: "Signals",
  description: "Crypto signals and experimental Gold forward testing.",
};

export default async function SignalsPage({searchParams}: {searchParams:Promise<{market?:string}>}) {
  const {market}=await searchParams;
  const gold=market==="gold";
  return <>
    <nav aria-label="Signal market" className="flex gap-1 border-b border-[var(--ha-line)] px-3 lg:px-6">
      {[{label:"Crypto",href:"/signals",active:!gold},{label:"Gold",href:"/signals?market=gold",active:gold}].map(t=><Link key={t.label} href={t.href} aria-current={t.active?"page":undefined} className={"border-b-2 px-4 py-3 text-[13px] font-semibold "+(t.active?"border-[var(--ha-cyan)] text-[var(--ha-ink)]":"border-transparent text-[var(--ha-faint)] hover:text-[var(--ha-muted)]")}>{t.label}</Link>)}
    </nav>
    {gold?<GoldSignalFeed/>:<SignalFeedTable/>}
  </>;
}
