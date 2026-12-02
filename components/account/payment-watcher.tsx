"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

/** After Xendit redirects back, wait for the webhook to mark the payment PAID, then refresh. */
export default function PaymentWatcher() {
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    const db = createClient();
    const started = Date.now();
    let stopped = false;
    async function check() {
      const { data } = await db.from("payments").select("status,paid_at").order("created_at", { ascending: false }).limit(1);
      if (stopped) return;
      if (data?.[0]?.status === "PAID") { window.location.replace("/billing?status=paid"); return; }
      if (Date.now() - started > 120_000) { setTimedOut(true); return; }
      window.setTimeout(check, 3000);
    }
    void check();
    return () => { stopped = true; };
  }, []);

  return <p role="status" className="mb-4 flex items-center gap-2 rounded-lg border border-[var(--ha-bull-line)] bg-[var(--ha-bull-soft)] px-4 py-3 text-[13px] text-[var(--ha-bull)]">
    {timedOut
      ? <>Pembayaran belum terkonfirmasi dari Xendit. Biasanya selesai dalam beberapa menit; muat ulang halaman ini nanti. Kalau lebih dari 1 jam, hubungi support.</>
      : <><Loader2 size={16} className="animate-spin"/> Pembayaran diterima. Menunggu konfirmasi dari Xendit untuk mengaktifkan paketmu…</>}
  </p>;
}
