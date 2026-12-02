"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import type { PlanId } from "@/lib/billing/plans";

export default function CheckoutButton({ plan, enabled, label }: { plan: PlanId; enabled: boolean; label: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function go() {
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.invoiceUrl) throw new Error(j.error ?? "Checkout is unavailable right now.");
      window.location.assign(j.invoiceUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Checkout is unavailable right now.");
      setBusy(false);
    }
  }

  return <div>
    <button type="button" onClick={go} disabled={!enabled || busy} className="ha-btn-primary w-full justify-center py-3 text-[14px] disabled:cursor-not-allowed disabled:opacity-40">
      {busy && <Loader2 size={16} className="animate-spin"/>} {label}
    </button>
    {error && <p role="alert" className="mt-2 text-[12px] text-[var(--ha-bear)]">{error}</p>}
  </div>;
}
