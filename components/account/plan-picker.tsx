"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Check, Crown, Loader2, Minus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/components/i18n/provider";
import { PLANS, formatIdr, type MembershipTier, type PlanId } from "@/lib/billing/plans";
import { orderErrorKey, type PayMethod } from "@/lib/billing/manual";
import { FEATURE_ROWS } from "@/lib/billing/tiers";

/** VIP / VVIP tabs, duration, payment method → creates a manual payment order. */
export default function PlanPicker({ methods, lifetime, initialTier, whatsapp, online = false }: {
  methods: PayMethod[]; lifetime: boolean; initialTier: MembershipTier; whatsapp: string; online?: boolean;
}) {
  const { t, locale } = useI18n();
  const p = t.pay, x = t.tiers;
  const router = useRouter();
  const [tier, setTier] = useState<MembershipTier>(lifetime ? "vvip" : initialTier);
  const [yearly, setYearly] = useState(false);
  const [method, setMethod] = useState<PayMethod | null>(methods[0] ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [couponText, setCouponText] = useState("");
  const [coupon, setCoupon] = useState<{ code: string; percent: number; discount: number } | null>(null);
  const [couponMsg, setCouponMsg] = useState("");
  const planId: PlanId = tier === "vip" ? (yearly ? "yearly" : "monthly") : (yearly ? "vvip_yearly" : "vvip_monthly");
  const plan = PLANS[planId];
  const monthly = PLANS[tier === "vip" ? "monthly" : "vvip_monthly"];
  const vvip = tier === "vvip";
  const blocked = lifetime && tier === "vip";

  const couponError = (msg: string) => {
    const key = Object.keys(p.couponErrors).find(k => msg.includes(k)) as keyof typeof p.couponErrors | undefined;
    return key ? p.couponErrors[key] : null;
  };
  async function applyCoupon(code: string) {
    setCouponMsg("");
    if (!code.trim()) { setCoupon(null); return; }
    const { data, error: e } = await createClient().rpc("ha_check_coupon", { p_code: code, p_plan: planId });
    const row = Array.isArray(data) ? data[0] : data;
    if (e || !row) { setCoupon(null); setCouponMsg(couponError(e?.message ?? "") ?? p.couponErrors.coupon_invalid); return; }
    setCoupon({ code: row.code, percent: row.percent, discount: row.discount_idr });
  }
  // A coupon may apply to one plan only: check it again when the plan changes.
  useEffect(() => {
    if (!coupon) return;
    const t0 = window.setTimeout(() => { void applyCoupon(coupon.code); }, 0);
    return () => window.clearTimeout(t0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planId]);

  async function payOnline() {
    if (blocked || vvip) return;
    setBusy(true); setError("");
    const res = await fetch("/api/billing/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan: planId }),
    }).catch(() => null);
    const j = await res?.json().catch(() => null) as { success?: boolean; invoiceUrl?: string; error?: string } | null;
    if (!res?.ok || !j?.invoiceUrl) { setError(j?.error || t.billing.errStart); setBusy(false); return; }
    window.location.assign(j.invoiceUrl);
  }

  async function go() {
    if (!method || blocked) return;
    setBusy(true); setError("");
    const { data, error: e } = await createClient().rpc("ha_create_payment_order", { p_plan: planId, p_method: method, p_coupon: coupon?.code ?? null });
    if (e || !data?.id) { setError(couponError(e?.message ?? "") ?? p.errors[orderErrorKey(e?.message ?? "")]); setBusy(false); return; }
    router.push(`/billing/pay/${data.id}`);
  }

  return <section className={"ha-panel overflow-hidden " + (vvip ? "border-[var(--ha-warn)]/45 shadow-[0_0_0_1px_rgba(245,185,66,.15),0_20px_60px_-30px_rgba(245,185,66,.35)]" : "")}>
    <div className="grid grid-cols-2 gap-1 border-b border-[var(--ha-line)] p-1.5" role="tablist">
      {(["vip", "vvip"] as const).map(id => <button key={id} type="button" role="tab" aria-selected={tier === id} onClick={() => setTier(id)}
        className={"rounded-lg py-2.5 text-[14px] font-bold tracking-wide transition " + (tier === id
          ? id === "vvip" ? "bg-[var(--ha-warn)] text-[#1a1203]" : "bg-[var(--ha-cyan)] text-[#03121c]"
          : "text-[var(--ha-faint)] hover:text-[var(--ha-ink)]")}>{id === "vvip" ? <span className="inline-flex items-center gap-1.5"><Crown size={15}/>VVIP</span> : "VIP"}</button>)}
    </div>

    <div className="p-5 sm:p-6">
      <p className="text-center text-[13px] text-[var(--ha-muted)]">{vvip ? x.vvipLede : x.vipLede}</p>
      {blocked && <p className="mt-2 text-center text-[12px] text-[var(--ha-warn)]">{p.lifetimeVip}</p>}

      <div className="mx-auto mt-4 grid max-w-xs grid-cols-2 gap-1 rounded-lg border border-[var(--ha-line)] p-1">
        {[false, true].map(y => <button key={String(y)} type="button" aria-pressed={yearly === y} onClick={() => setYearly(y)}
          className={"rounded-md py-1.5 text-[12px] font-semibold " + (yearly === y ? "bg-[var(--ha-raised)] text-[var(--ha-ink)]" : "text-[var(--ha-faint)]")}>{y ? p.yearly : p.monthly}</button>)}
      </div>

      <div className="mt-5 text-center">
        <div className={"text-[13px] font-bold tracking-[.18em] " + (vvip ? "text-[var(--ha-warn)]" : "text-[var(--ha-cyan)]")}>{plan.name.toUpperCase()}</div>
        {coupon && <div className="text-[14px] text-[var(--ha-faint)] line-through tabular-nums">{formatIdr(plan.priceIdr)}</div>}
        <div className="mt-1 text-[36px] font-bold tabular-nums">{formatIdr(plan.priceIdr - (coupon?.discount ?? 0))}<span className="text-[14px] font-medium text-[var(--ha-faint)]">{yearly ? p.perYear : p.perMonth}</span></div>
        {yearly && <div className="text-[12px] text-[var(--ha-bull)]">{formatIdr(Math.round(plan.priceIdr / 12))}{p.perMonth} · {locale === "id" ? "hemat" : "save"} {formatIdr(monthly.priceIdr * 12 - plan.priceIdr)}</div>}
      </div>

      <ul className="mx-auto mt-5 grid max-w-md gap-1.5 text-[13px]">
        {FEATURE_ROWS.map(r => {
          const on = r[tier];
          return <li key={r.id} className={"flex items-center gap-2 " + (on ? "text-[var(--ha-ink)]" : "text-[var(--ha-faint)] line-through decoration-[var(--ha-line-strong)]")}>
            {on ? <Check size={15} className={vvip ? "text-[var(--ha-warn)]" : "text-[var(--ha-bull)]"}/> : <Minus size={15}/>}
            {x.featureNames[r.id as keyof typeof x.featureNames]}{on === "partial" && <span className="text-[11px] text-[var(--ha-faint)]">({x.partial})</span>}
          </li>;
        })}
      </ul>

      <div className="mt-6">
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">{p.method}</div>
        {methods.length === 0
          ? <p className="rounded-lg border border-[var(--ha-line)] px-4 py-3 text-[13px] text-[var(--ha-muted)]">{p.noMethods} {whatsapp && <a className="text-[var(--ha-cyan)] underline" href={`https://wa.me/${whatsapp}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>}</p>
          : <div className="grid gap-2 sm:grid-cols-3">
            {methods.map(m => <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)}
              className={"rounded-lg border px-3 py-2.5 text-left transition " + (method === m ? (vvip ? "border-[var(--ha-warn)] bg-[var(--ha-warn)]/10" : "border-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)]") : "border-[var(--ha-line)] hover:border-[var(--ha-line-strong)]")}>
              <div className="text-[13px] font-bold">{p.methods[m]}</div>
              <div className="mt-0.5 text-[11px] leading-4 text-[var(--ha-faint)]">{p.methodHint[m]}</div>
            </button>)}
          </div>}
      </div>

      <div className="mt-4">
        <div className="flex gap-2">
          <input value={couponText} onChange={e => { setCouponText(e.target.value.toUpperCase()); setCouponMsg(""); }} placeholder={p.coupon} maxLength={24}
            className="ha-input min-w-0 flex-1 font-mono text-[13px] tracking-wider" aria-label={p.coupon}/>
          <button type="button" onClick={() => void applyCoupon(couponText)} className="ha-btn-ghost px-4">{p.couponApply}</button>
        </div>
        {coupon && <p className="mt-1.5 text-[12px] font-semibold text-[var(--ha-bull)]">{p.couponOk(coupon.percent, formatIdr(coupon.discount))}</p>}
        {couponMsg && <p role="alert" className="mt-1.5 text-[12px] text-[var(--ha-bear)]">{couponMsg}</p>}
      </div>

      {online && !vvip && <button type="button" onClick={() => void payOnline()} disabled={busy || blocked}
        className="mb-2 flex w-full flex-col items-center justify-center rounded-lg border border-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)] px-4 py-3 text-[14px] font-bold text-[var(--ha-cyan)] disabled:opacity-40">
        {busy && <Loader2 size={16} className="animate-spin"/>}{p.instant}
        <span className="mt-0.5 text-[11px] font-medium text-[var(--ha-muted)]">{p.instantHint}</span>
      </button>}
      {online && vvip && <p className="mb-2 text-center text-[12px] text-[var(--ha-muted)]">{p.instantVvip}</p>}
      <button type="button" onClick={go} disabled={!method || busy || blocked}
        className={"mt-5 flex w-full items-center justify-center gap-2 rounded-lg py-3 text-[14px] font-bold transition disabled:cursor-not-allowed disabled:opacity-40 " + (vvip ? "bg-[var(--ha-warn)] text-[#1a1203] hover:brightness-110" : "ha-btn-primary")}>
        {busy && <Loader2 size={16} className="animate-spin"/>}{busy ? t.billing.processing : `${p.continue} · ${formatIdr(plan.priceIdr - (coupon?.discount ?? 0))}`}
      </button>
      {error && <p role="alert" className="mt-2 text-center text-[12px] text-[var(--ha-bear)]">{error}</p>}
    </div>
  </section>;
}
