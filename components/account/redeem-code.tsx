"use client";

import { useState } from "react";
import { Check, KeyRound, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const MESSAGES: Record<string, string> = {
  redeemed_monthly: "Berhasil! Pro 1 bulan ditambahkan ke akunmu.",
  redeemed_yearly: "Berhasil! Pro 1 tahun ditambahkan ke akunmu.",
  redeemed_lifetime: "Berhasil! Akunmu sekarang Pro Permanen.",
  invalid: "Kode tidak ditemukan. Periksa lagi penulisannya.",
  expired: "Kode ini sudah kedaluwarsa.",
  used_up: "Kode ini sudah dipakai sampai batasnya.",
  already_redeemed: "Kamu sudah pernah memakai kode ini.",
  not_signed_in: "Silakan masuk dulu.",
};

/** "Punya kode premium?" box: monthly, yearly or lifetime codes made by the owner. */
export default function RedeemCode() {
  const [code, setCode] = useState("");
  const [state, setState] = useState<"" | "busy" | "ok" | "error">("");
  const [message, setMessage] = useState("");

  async function redeem(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim()) return;
    setState("busy"); setMessage("");
    const { data, error } = await createClient().rpc("ha_redeem_code", { p_code: code });
    const result = typeof data === "string" ? data : "";
    if (error || !result.startsWith("redeemed_")) {
      setState("error"); setMessage(MESSAGES[result] ?? "Kode gagal dipakai. Coba lagi.");
      return;
    }
    setState("ok"); setMessage(MESSAGES[result]);
    window.setTimeout(() => window.location.reload(), 1400);
  }

  return <form onSubmit={redeem} className="ha-panel p-5">
    <h2 className="mb-1 flex items-center gap-2 text-[14px] font-bold"><KeyRound size={16} className="text-[var(--ha-cyan)]"/> Punya kode premium?</h2>
    <p className="mb-3 text-[12px] text-[var(--ha-muted)]">Masukkan kode dengan format HA-XXXX-XXXX-XXXX.</p>
    <div className="flex flex-wrap gap-2">
      <input value={code} onChange={e => { setCode(e.target.value.toUpperCase()); setState(""); }}
        placeholder="HA-XXXX-XXXX-XXXX" maxLength={24} autoComplete="off" spellCheck={false} aria-label="Kode premium"
        className="min-w-[220px] flex-1 rounded-lg border border-[var(--ha-line-strong)] bg-[var(--ha-bg)] px-3.5 py-2.5 font-mono text-[14px] tracking-wider outline-none focus:border-[var(--ha-cyan)]"/>
      <button disabled={state === "busy" || state === "ok"} className="ha-btn-primary disabled:opacity-60">
        {state === "busy" ? <Loader2 size={15} className="animate-spin"/> : state === "ok" ? <Check size={15}/> : null} Pakai kode
      </button>
    </div>
    {message && <p role={state === "error" ? "alert" : "status"} className={"mt-2 text-[12px] " + (state === "error" ? "text-[var(--ha-bear)]" : "text-[var(--ha-bull)]")}>{message}</p>}
  </form>;
}
