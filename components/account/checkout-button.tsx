"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import type { PlanId } from "@/lib/billing/plans";
import { useI18n } from "@/components/i18n/provider";
import type { Dictionary } from "@/lib/i18n/dictionary";

function checkoutMessage(raw: string, b: Dictionary["billing"]) {
  const known: Record<string, string> = {
    "Silakan masuk dulu.": b.errSignIn,
    "Paket tidak dikenal.": b.errPlan,
    "Pembayaran online segera hadir. Hubungi kami untuk aktivasi.": b.errSoon,
    "Terlalu banyak percobaan checkout hari ini. Coba lagi besok atau hubungi support.": b.errRate,
    "Checkout gagal dimulai. Coba lagi.": b.errStart,
    "Penyedia pembayaran sedang tidak tersedia. Coba lagi sebentar lagi.": b.errProvider,
    "Checkout sedang tidak tersedia.": b.checkoutUnavailable,
  };
  return known[raw] ?? b.checkoutUnavailable;
}

export default function CheckoutButton({ plan, enabled, label }: { plan: PlanId; enabled: boolean; label: string }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function go() {
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.invoiceUrl) throw new Error(typeof j.error === "string" ? j.error : t.billing.checkoutUnavailable);
      window.location.assign(j.invoiceUrl);
    } catch (e) {
      setError(checkoutMessage(e instanceof Error ? e.message : "", t.billing));
      setBusy(false);
    }
  }

  return <div>
    <button type="button" onClick={go} disabled={!enabled || busy} className="ha-btn-primary w-full justify-center py-3 text-[14px] disabled:cursor-not-allowed disabled:opacity-40" aria-busy={busy}>
      {busy && <Loader2 size={16} className="animate-spin"/>} {busy ? t.billing.processing : label}
    </button>
    {error && <p role="alert" className="mt-2 text-[12px] text-[var(--ha-bear)]">{error}</p>}
  </div>;
}
