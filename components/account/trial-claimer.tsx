"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { ExpiryBanner } from "@/components/account/trial-banner";
import { claimInvite, claimTrial } from "@/lib/billing/claim-client";
import { referralTrialLength, type AccessState } from "@/lib/billing/plans";
import type { TrialResult } from "@/lib/billing/trial-claim";

const CHECKED = "ha:invite-checked";

/**
 * Accounts that never had VIP. Finishes a friend invite that onboarding could not
 * (once per browser session); everyone else sees the free-account bar.
 */
export default function TrialClaimer({ access }: { access: AccessState }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const started = useRef(false);
  const [state, setState] = useState<TrialResult | null>(null);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    try {
      if (window.sessionStorage.getItem(CHECKED)) return;
      window.sessionStorage.setItem(CHECKED, "1");
    } catch { /* private mode: check again */ }
    void (async () => {
      // A recorded invite whose trial call failed has no stored code left, so ask once anyway.
      const result = await claimInvite() ?? await claimTrial();
      setState(result);
      if (result === "granted") router.refresh();
    })();
  }, [router]);

  if (state === null || state === "no_invite" || state === "already" || state === "failed" || state === "no_user") return <ExpiryBanner access={access}/>;
  const good = state === "granted";
  return <div role="status" className={"flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b px-4 py-2 text-center text-[12px] " +
    (good ? "border-[var(--ha-cyan)]/30 bg-[var(--ha-cyan-soft)] text-[var(--ha-cyan)]" : "border-[#f5b942]/30 bg-[#2a1f05] text-[#f5d58a]")}>
    {good && <Sparkles size={14}/>}
    <span>{good ? t.trial.granted(referralTrialLength(locale)) : t.trial[state]}</span>
    {!good && <Link href="/billing" className="font-bold underline underline-offset-2">{t.tiers.choosePlan}</Link>}
  </div>;
}
