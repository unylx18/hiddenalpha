"use client";

import { useI18n } from "@/components/i18n/provider";
import type { SignalTier } from "@/lib/billing/tiers";

/** "VIP" / "VVIP" chip. `label` shows the long form ("SINYAL VVIP"), like a notification tag. */
export function TierBadge({ tier, label = false }: { tier: SignalTier; label?: boolean }) {
  const { t } = useI18n();
  const text = label ? (tier === "vvip" ? t.tiers.vvipSignal : t.tiers.vipSignal) : tier === "vvip" ? t.tiers.vvip : t.tiers.vip;
  return <span className={"inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wider " +
    (tier === "vvip" ? "border-[var(--ha-warn)]/60 bg-[var(--ha-warn)]/10 text-[var(--ha-warn)] shadow-[0_0_10px_rgba(245,185,66,.18)]" : "border-[var(--ha-cyan)]/50 text-[var(--ha-cyan)]")}>{text}</span>;
}
