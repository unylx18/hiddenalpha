"use client";

import Link from "next/link";
import type { AccessState } from "@/lib/billing/plans";
import { useI18n } from "@/components/i18n/provider";

/** Thin top bar in the app when a trial or paid period is about to end. */
export function ExpiryBanner({ access }: { access: AccessState }) {
  const { t } = useI18n();
  if (!access.hasAccess || access.daysLeft === null || access.daysLeft > 3) return null;
  const trial = access.tier === "trial";
  const when = access.daysLeft <= 1 ? t.banner.today : t.banner.inDays(access.daysLeft);
  return <div role="status" className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-[#f5b942]/30 bg-[#2a1f05] px-4 py-2 text-center text-[12px] text-[#f5d58a]">
    <span>{trial ? t.banner.trialEnds(when) : t.banner.planEnds(when)} {t.banner.locked}</span>
    <Link href="/billing" className="font-bold text-[#ffe3a3] underline underline-offset-2 hover:text-white">{trial ? t.banner.choose : t.banner.renew}</Link>
  </div>;
}
