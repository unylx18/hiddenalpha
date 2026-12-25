"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { formatAccessLeft, trialStage, type AccessState } from "@/lib/billing/plans";
import { useI18n } from "@/components/i18n/provider";

const BANNER_EVENT = "ha:banner-dismiss";
function subscribeBanner(cb: () => void) {
  window.addEventListener(BANNER_EVENT, cb);
  return () => window.removeEventListener(BANNER_EVENT, cb);
}
function bannerDismissed(endsAt: string | null, stage: string | null) {
  if (!endsAt || (stage !== "welcome" && stage !== "mid")) return false;
  try { return window.localStorage.getItem(`ha:banner:${endsAt}:${stage}`) === "1"; } catch { return false; }
}

/** Top bar for trial welcome, midpoint, last hours, payment grace, and win-back. */
export function ExpiryBanner({ access }: { access: AccessState }) {
  const { t, locale } = useI18n();
  const stage = trialStage(access);
  const left = formatAccessLeft(access, locale);
  const dismissible = stage === "welcome" || stage === "mid";
  const hidden = useSyncExternalStore(subscribeBanner, () => bannerDismissed(access.endsAt, stage), () => false);
  if (!stage || hidden) return null;

  const calm = stage === "welcome" || stage === "grace" || stage === "free";
  const bar = "sticky top-0 z-50 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b px-4 py-2 text-center text-[12px] " +
    (calm ? "border-[var(--ha-cyan)]/30 bg-[var(--ha-cyan-soft)] text-[var(--ha-ink)]" : "border-[#f5b942]/30 bg-[#2a1f05] text-[#f5d58a]");
  const link = calm ? "font-bold text-[var(--ha-cyan)] underline underline-offset-2" : "font-bold text-[#ffe3a3] underline underline-offset-2 hover:text-white";
  const message = stage === "welcome" ? t.banner.welcome
    : stage === "mid" ? t.banner.mid
    : stage === "urgent" ? `${t.banner.urgent} ${left ?? ""}`.trim()
    : stage === "grace" ? t.banner.grace(left ?? "")
    : stage === "paid" ? `${access.tier === "trial" ? t.banner.trialEnds(left ?? t.banner.today) : t.banner.planEnds(left ?? t.banner.today)} ${t.banner.locked}`
    : stage === "free" ? t.banner.free
    : t.banner.winback;
  const href = stage === "welcome" ? "/signals" : "/billing";
  const cta = stage === "welcome" ? t.banner.welcomeCta : stage === "mid" ? t.banner.midCta : stage === "free" ? t.banner.freeCta : stage === "winback" || stage === "urgent" || stage === "grace" ? t.banner.choose : t.banner.renew;

  function dismiss() {
    if (access.endsAt && stage) {
      try { window.localStorage.setItem(`ha:banner:${access.endsAt}:${stage}`, "1"); } catch { /* ignore */ }
    }
    window.dispatchEvent(new Event(BANNER_EVENT));
  }

  return <div role="status" className={bar}>
    <span>{message}</span>
    <Link href={href} className={link}>{cta}</Link>
    {dismissible && <button type="button" onClick={dismiss} aria-label={t.banner.dismiss} className="rounded p-0.5 text-current opacity-70 hover:opacity-100"><X size={14}/></button>}
  </div>;
}
