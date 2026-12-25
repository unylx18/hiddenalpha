"use client";

import { useState, useSyncExternalStore } from "react";
import { Check, KeyRound, Loader2, MessageCircle } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { redeemCode, storedVipCode } from "@/lib/billing/claim-client";
import { redeemedDays } from "@/lib/billing/trial-claim";

const WHATSAPP = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP ?? "").replace(/\D/g, "");
const noStore = () => () => undefined;

/**
 * "Punya kode VIP?" box for promo codes and premium codes. A code from a shared
 * link is filled in already. `onDone` replaces the default page reload.
 */
export default function RedeemCode({ onDone, ask = false }: { onDone?: (message: string) => void; ask?: boolean }) {
  const { t } = useI18n();
  const r = t.redeem;
  const messages: Record<string, string> = {
    redeemed_monthly: r.monthly,
    redeemed_yearly: r.yearly,
    redeemed_lifetime: r.lifetime,
    invalid: r.invalid,
    expired: r.expired,
    used_up: r.usedUp,
    already_redeemed: r.already,
    trial_used: r.trialUsed,
    device_used: r.deviceUsed,
    has_plan: r.hasPlan,
    unverified: t.trial.unverified,
    disposable: t.trial.disposable,
    not_signed_in: r.signedOut,
    coupon_checkout: r.checkoutOnly,
  };
  const saved = useSyncExternalStore(noStore, storedVipCode, () => "");
  const [typed, setTyped] = useState<string | null>(null);
  const code = typed ?? saved;
  const [state, setState] = useState<"" | "busy" | "ok" | "error">("");
  const [message, setMessage] = useState("");

  async function redeem(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim() || state === "busy") return;
    setTyped(code); setState("busy"); setMessage("");
    const result = await redeemCode(code);
    if (!result.startsWith("redeemed_")) {
      setState("error"); setMessage(messages[result] ?? r.failed);
      return;
    }
    const days = redeemedDays(result);
    const text = days ? r.days(days.tier, days.days) : messages[result] ?? r.monthly;
    setState("ok"); setMessage(text);
    if (onDone) onDone(text); else window.setTimeout(() => window.location.reload(), 1400);
  }

  return <form onSubmit={redeem} className="ha-panel p-5 text-left">
    <h2 className="mb-1 flex items-center gap-2 text-[14px] font-bold"><KeyRound size={16} className="text-[var(--ha-cyan)]"/> {r.title}</h2>
    <p className="mb-3 text-[12px] leading-5 text-[var(--ha-muted)]">{r.hint}</p>
    <div className="flex flex-wrap gap-2">
      <input value={code} onChange={e => { setTyped(e.target.value.toUpperCase()); setState(""); setMessage(""); }}
        placeholder={r.placeholder} maxLength={24} autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-label={r.label}
        className="min-w-[180px] flex-1 rounded-lg border border-[var(--ha-line-strong)] bg-[var(--ha-bg)] px-3.5 py-2.5 font-mono text-[14px] tracking-wider outline-none focus:border-[var(--ha-cyan)]"/>
      <button disabled={state === "busy" || state === "ok" || !code.trim()} className="ha-btn-primary disabled:opacity-60">
        {state === "busy" ? <Loader2 size={15} className="animate-spin"/> : state === "ok" ? <Check size={15}/> : null} {r.submit}
      </button>
    </div>
    {message && <p role={state === "error" ? "alert" : "status"} className={"mt-2 text-[12px] " + (state === "error" ? "text-[var(--ha-bear)]" : "text-[var(--ha-bull)]")}>{message}</p>}
    {ask && WHATSAPP && state !== "ok" && <a href={`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(r.askText)}`} target="_blank" rel="noopener noreferrer"
      className="mt-3 inline-flex min-h-9 items-center gap-1.5 text-[13px] font-semibold text-[var(--ha-cyan)]"><MessageCircle size={15}/>{r.ask}</a>}
  </form>;
}
