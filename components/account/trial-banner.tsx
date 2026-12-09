"use client";

import Link from "next/link";
import type { AccessState } from "@/lib/billing/plans";
import { useI18n } from "@/components/i18n/provider";

/** Thin top bar in the app when a trial or paid period is about to end, or has ended. */
export function ExpiryBanner({ access }: { access: AccessState }) {
  const { t, locale } = useI18n();
  const bar = "sticky top-0 z-50 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-[#f5b942]/30 bg-[#2a1f05] px-4 py-2 text-center text-[12px] text-[#f5d58a]";
  const link = "font-bold text-[#ffe3a3] underline underline-offset-2 hover:text-white";
  if (!access.hasAccess) {
    return <div role="status" className={bar}>
      <span>{locale === "id" ? "Trial atau paketmu sudah berakhir. Radar dan log hasil sinyal tetap terbuka." : "Your trial or plan has ended. Radar and the signal results stay open."}</span>
      <Link href="/billing" className={link}>{t.banner.choose}</Link>
    </div>;
  }
  const trial = access.tier === "trial";
  if (trial && access.hoursLeft != null) {
    return <div role="status" className={bar}>
      <span>{locale === "id" ? `Trial VIP: ${t.trial.hoursLeft(access.hoursLeft)}.` : `VIP trial: ${t.trial.hoursLeft(access.hoursLeft)}.`} {t.banner.locked}</span>
      <Link href="/billing" className={link}>{t.banner.choose}</Link>
    </div>;
  }
  if (access.daysLeft === null || access.daysLeft > 3) return null;
  const when = access.daysLeft <= 1 ? t.banner.today : t.banner.inDays(access.daysLeft);
  return <div role="status" className={bar}>
    <span>{trial ? t.banner.trialEnds(when) : t.banner.planEnds(when)} {t.banner.locked}</span>
    <Link href="/billing" className={link}>{trial ? t.banner.choose : t.banner.renew}</Link>
  </div>;
}
