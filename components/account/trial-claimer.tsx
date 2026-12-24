"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { claimStoredReferral } from "@/lib/billing/referral-client";
import { isDeviceId, newDeviceId, type TrialResult } from "@/lib/billing/trial-claim";

const KEY = "hiddenalpha:device";
function deviceId(): string | null {
  try {
    const have = window.localStorage.getItem(KEY);
    if (isDeviceId(have)) return have;
    const fresh = newDeviceId();
    window.localStorage.setItem(KEY, fresh);
    return fresh;
  } catch { return null; }
}

/** Claims the one-time 6-hour VIP trial the first time a new account opens the app. */
export default function TrialClaimer() {
  const { t } = useI18n();
  const router = useRouter();
  const started = useRef(false);
  const [state, setState] = useState<"claiming" | TrialResult>("claiming");

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    (async () => {
      try {
        const res = await fetch("/api/trial/claim", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ device: deviceId() }) });
        const j = await res.json().catch(() => ({})) as { result?: TrialResult };
        setState(j.result ?? "failed");
        if (j.result === "granted") { await claimStoredReferral(); router.refresh(); }
      } catch { setState("failed"); }
    })();
  }, [router]);

  const copy = t.trial as Record<string, unknown>;
  const text = state === "claiming" ? t.trial.claiming : typeof copy[state] === "string" ? copy[state] as string : t.trial.failed;
  const good = state === "claiming" || state === "granted";
  return <div role="status" className={"flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b px-4 py-2 text-center text-[12px] " +
    (good ? "border-[var(--ha-cyan)]/30 bg-[var(--ha-cyan-soft)] text-[var(--ha-cyan)]" : "border-[#f5b942]/30 bg-[#2a1f05] text-[#f5d58a]")}>
    {state === "claiming" ? <Loader2 size={14} className="animate-spin"/> : state === "granted" ? <Sparkles size={14}/> : null}
    <span>{text}</span>
    {!good && <Link href="/billing" className="font-bold underline underline-offset-2">{t.tiers.choosePlan}</Link>}
  </div>;
}
