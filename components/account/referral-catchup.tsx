"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { claimStoredReferral } from "@/lib/billing/claim-client";

/** Retries a signup referral code after the trial exists. Renders nothing. */
export default function ReferralCatchup() {
  const router = useRouter();
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void claimStoredReferral().then(result => { if (result === "claimed") router.refresh(); });
  }, [router]);
  return null;
}
