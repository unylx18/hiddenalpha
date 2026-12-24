"use client";

import Link from "next/link";
import { Lock } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { formatWhen } from "@/lib/i18n/trade-copy";
import { isGoldEngine, type SignalTeaser } from "@/lib/trading/v2/signal-feed";
import CoinIcon from "./coin-icon";
import { TierBadge } from "./tier-badge";

const base = (sym: string) => sym.replace(/USDT$/, "");

/** Pair, direction, and time stay readable. Prices are a blur, not the real levels. */
export function LockedSignalPreview({ teaser, large = false }: { teaser: SignalTeaser; large?: boolean }) {
  const { t, locale } = useI18n();
  const x = t.tiers;
  const pair = teaser.symbol ? (isGoldEngine(teaser.engine) ? "XAU" : `${base(teaser.symbol)}/USDT`) : x.locked;
  const long = teaser.side !== "SHORT";
  return <div className={"ha-panel overflow-hidden " + (large ? "p-6" : "p-4")}>
    <div className="flex flex-wrap items-center gap-2">
      {teaser.symbol ? <CoinIcon symbol={teaser.symbol} size={large ? 36 : 28}/> : <Lock size={16} className="text-[var(--ha-cyan)]"/>}
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <b className={large ? "text-[20px]" : "text-[15px]"}>{pair}</b>
          {teaser.symbol && <span className={"rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wider " + (long ? "bg-[var(--ha-bull-soft)] text-[var(--ha-bull)]" : "bg-[var(--ha-bear-soft)] text-[var(--ha-bear)]")}>{teaser.side}</span>}
          <TierBadge tier={teaser.tier}/>
        </div>
        <p className="text-[11px] text-[var(--ha-faint)]">{formatWhen(teaser.signalAt, locale)} WIB</p>
      </div>
    </div>
    <div className="relative mt-3">
      <div className="grid grid-cols-3 gap-2 blur-[6px] select-none" aria-hidden="true">
        {["00.00", "00.00", "00.00"].map((n, i) => <div key={i} className="rounded-lg bg-[var(--ha-bg)] px-2 py-2 text-[12px] tabular-nums text-[var(--ha-muted)]">{n}</div>)}
      </div>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="rounded-full border border-[var(--ha-line-strong)] bg-[var(--ha-panel)]/90 px-3 py-1 text-[11px] font-semibold text-[var(--ha-ink)]">{x.previewLevels}</span>
      </div>
    </div>
    <p className="mt-3 text-[12px] leading-5 text-[var(--ha-muted)]">
      {teaser.rr != null && Number.isFinite(teaser.rr) ? x.previewRr(teaser.rr.toLocaleString(locale === "id" ? "id-ID" : "en-US", { maximumFractionDigits: 1 })) : x.previewTrail}
      {" "}{x.previewNote}
    </p>
    <Link href={`/billing?tier=${teaser.tier}`} className={"mt-4 inline-flex " + (large ? "ha-btn-primary px-5 py-2.5" : "text-[12px] font-bold text-[var(--ha-cyan)] underline underline-offset-2")}>
      {teaser.tier === "vvip" ? x.upgradeVvip : x.previewCta}
    </Link>
  </div>;
}
