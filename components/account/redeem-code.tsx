"use client";

import { useState } from "react";
import { Check, KeyRound, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/components/i18n/provider";

/** "Punya kode premium?" box: monthly, yearly or lifetime codes made by the owner. */
export default function RedeemCode() {
  const { t } = useI18n();
  const messages: Record<string, string> = {
    redeemed_monthly: t.redeem.monthly,
    redeemed_yearly: t.redeem.yearly,
    redeemed_lifetime: t.redeem.lifetime,
    invalid: t.redeem.invalid,
    expired: t.redeem.expired,
    used_up: t.redeem.usedUp,
    already_redeemed: t.redeem.already,
    not_signed_in: t.redeem.signedOut,
    coupon_checkout: t.redeem.checkoutOnly,
  };
  const daysMessage = (r: string) => {
    const m = /^redeemed_days_(vip|vvip)_(\d+)$/.exec(r);
    return m ? t.redeem.days(m[1].toUpperCase(), Number(m[2])) : null;
  };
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
      setState("error"); setMessage(messages[result] ?? t.redeem.failed);
      return;
    }
    setState("ok"); setMessage(daysMessage(result) ?? messages[result] ?? t.redeem.monthly);
    window.setTimeout(() => window.location.reload(), 1400);
  }

  return <form onSubmit={redeem} className="ha-panel p-5">
    <h2 className="mb-1 flex items-center gap-2 text-[14px] font-bold"><KeyRound size={16} className="text-[var(--ha-cyan)]"/> {t.redeem.title}</h2>
    <p className="mb-3 text-[12px] text-[var(--ha-muted)]">{t.redeem.hint}</p>
    <div className="flex flex-wrap gap-2">
      <input value={code} onChange={e => { setCode(e.target.value.toUpperCase()); setState(""); }}
        placeholder="HA-XXXX-XXXX-XXXX / PROMO" maxLength={24} autoComplete="off" spellCheck={false} aria-label={t.redeem.label}
        className="min-w-[220px] flex-1 rounded-lg border border-[var(--ha-line-strong)] bg-[var(--ha-bg)] px-3.5 py-2.5 font-mono text-[14px] tracking-wider outline-none focus:border-[var(--ha-cyan)]"/>
      <button disabled={state === "busy" || state === "ok"} className="ha-btn-primary disabled:opacity-60">
        {state === "busy" ? <Loader2 size={15} className="animate-spin"/> : state === "ok" ? <Check size={15}/> : null} {t.redeem.submit}
      </button>
    </div>
    {message && <p role={state === "error" ? "alert" : "status"} className={"mt-2 text-[12px] " + (state === "error" ? "text-[var(--ha-bear)]" : "text-[var(--ha-bull)]")}>{message}</p>}
  </form>;
}
