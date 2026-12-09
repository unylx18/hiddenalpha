"use client";

import Link from "next/link";
import { Check, Lock, Minus, Radar, Trophy } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { FEATURE_ROWS } from "@/lib/billing/tiers";

/** Full-page lock with the VIP / VVIP comparison. */
export default function UpgradeWall({ need }: { need: "vip" | "vvip" }) {
  const { t } = useI18n();
  const x = t.tiers;
  return <div className="mx-auto max-w-2xl px-4 py-10 lg:py-16">
    <div className="ha-panel p-6 text-center sm:p-8">
      <span className={"mx-auto flex h-12 w-12 items-center justify-center rounded-full border " + (need === "vvip" ? "border-[var(--ha-warn)]/50 text-[var(--ha-warn)]" : "border-[var(--ha-line-strong)] text-[var(--ha-cyan)]")}><Lock size={20}/></span>
      <h1 className="mt-4 text-[20px] font-bold">{need === "vvip" ? x.wallTitleVvip : x.wallTitleVip}</h1>
      <p className="mx-auto mt-2 max-w-md text-[13px] leading-6 text-[var(--ha-muted)]">{need === "vvip" ? x.wallBodyVvip : x.wallBodyVip}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Link href={`/billing?tier=${need}`} className="ha-btn-primary px-5 py-2.5">{need === "vvip" ? x.upgradeVvip : x.choosePlan}</Link>
        <Link href="/radar" className="ha-btn-ghost px-4 py-2.5"><Radar size={15}/> {t.nav.radar}</Link>
        <Link href="/signals" className="ha-btn-ghost px-4 py-2.5"><Trophy size={15}/> {x.resultsTitle}</Link>
      </div>
    </div>
    <FeatureTable className="mt-5" highlight={need}/>
  </div>;
}

export function FeatureTable({ className = "", highlight }: { className?: string; highlight?: "vip" | "vvip" }) {
  const { t } = useI18n();
  const x = t.tiers;
  const cell = (v: boolean | "partial") => v === true
    ? <Check size={16} className="mx-auto text-[var(--ha-bull)]" aria-label={x.included}/>
    : v === "partial" ? <span className="text-[11px] font-semibold text-[var(--ha-muted)]">{x.partial}</span>
    : <Minus size={16} className="mx-auto text-[var(--ha-faint)]" aria-label={x.notIncluded}/>;
  return <div className={"ha-panel overflow-hidden " + className}>
    <table className="w-full text-[13px]">
      <caption className="sr-only">{x.compare}</caption>
      <thead><tr className="border-b border-[var(--ha-line)] text-[11px] uppercase tracking-wider">
        <th className="px-4 py-3 text-left font-semibold text-[var(--ha-faint)]">{x.compare}</th>
        <th className={"w-20 px-2 py-3 text-center font-bold " + (highlight === "vip" ? "text-[var(--ha-cyan)]" : "text-[var(--ha-muted)]")}>VIP</th>
        <th className={"w-20 px-2 py-3 text-center font-bold " + (highlight === "vvip" ? "text-[var(--ha-warn)]" : "text-[var(--ha-warn)]/80")}>VVIP</th>
      </tr></thead>
      <tbody>{FEATURE_ROWS.map(r => <tr key={r.id} className="border-b border-[var(--ha-line)] last:border-b-0">
        <td className="px-4 py-2.5 text-[var(--ha-ink)]">{x.featureNames[r.id as keyof typeof x.featureNames]}</td>
        <td className="px-2 py-2.5 text-center">{cell(r.vip)}</td>
        <td className="px-2 py-2.5 text-center">{cell(r.vvip)}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}
