"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { claimStoredReferral, claimTrial } from "@/lib/billing/claim-client";
import { trialLength } from "@/lib/billing/plans";
import type { TrialResult } from "@/lib/billing/trial-claim";

/** Claims the one-time VIP trial the first time a new account opens the app. */
export default function TrialClaimer() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const started = useRef(false);
  const [state, setState] = useState<"claiming" | TrialResult>("claiming");

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const result = await claimTrial();
      // Main claims the referral only after the trial starts. Claiming it here as well
      // covers a trial that was already granted, and the database accepts either order.
      const referral = await claimStoredReferral();
      setState(result);
      if (result === "granted" || referral === "claimed") router.refresh();
    })();
  }, [router]);

  const len = trialLength(locale);
  const copy = t.trial as Record<string, unknown>;
  const text = state === "claiming" ? t.trial.claiming(len)
    : state === "granted" ? t.trial.granted(len)
    : typeof copy[state] === "string" ? copy[state] as string : t.trial.failed;
  const good = state === "claiming" || state === "granted";
  return <div role="status" className={"flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b px-4 py-2 text-center text-[12px] " +
    (good ? "border-[var(--ha-cyan)]/30 bg-[var(--ha-cyan-soft)] text-[var(--ha-cyan)]" : "border-[#f5b942]/30 bg-[#2a1f05] text-[#f5d58a]")}>
    {state === "claiming" ? <Loader2 size={14} className="animate-spin"/> : state === "granted" ? <Sparkles size={14}/> : null}
    <span>{text}</span>
    {!good && <Link href="/billing" className="font-bold underline underline-offset-2">{t.tiers.choosePlan}</Link>}
  </div>;
}
