import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getAccount } from "@/lib/auth/account";
import { createClient } from "@/lib/supabase/server";
import { PLANS, formatIdr } from "@/lib/billing/plans";
import { ORDER_COLUMNS, orderAmount, type PaymentOrder } from "@/lib/billing/manual";
import { Logo } from "@/components/v2/logo-mark";
import PrintButton from "@/components/account/print-button";
import { SUPPORT_EMAIL } from "@/components/legal/legal-page";
import { dictionary } from "@/lib/i18n/dictionary";
import { localeTag } from "@/lib/i18n/locale";
import { getLocale } from "@/lib/i18n/server";

export const metadata: Metadata = { title: "Invoice", robots: { index: false } };

/** Printable invoice / receipt for one manual payment order. */
export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const account = await getAccount();
  if (!account) redirect(`/login?next=/billing/invoice/${id}`);
  const supabase = await createClient();
  const { data } = await supabase.from("payment_orders").select(ORDER_COLUMNS).eq("id", id).maybeSingle();
  if (!data) notFound();
  const o = data as PaymentOrder;
  const locale = account.locale ?? await getLocale();
  const p = dictionary[locale].pay;
  const date = (iso: string | null) => iso ? new Date(iso).toLocaleDateString(localeTag(locale), { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" }) : "—";
  const paid = o.status === "approved";
  const plan = PLANS[o.plan];
  return <div className="min-h-screen bg-[var(--ha-bg)] px-4 py-8 text-[var(--ha-ink)] print:bg-white print:p-0 print:text-black">
    <div className="mx-auto max-w-2xl">
      <div className="mb-4 flex justify-end gap-2 print:hidden"><PrintButton label={p.print}/></div>
      <article className="ha-panel relative overflow-hidden p-8 print:border-0 print:shadow-none">
        <div className={"absolute right-6 top-6 rotate-[8deg] rounded-md border-2 px-3 py-1 text-[14px] font-black tracking-[.2em] " + (paid ? "border-[var(--ha-bull)] text-[var(--ha-bull)]" : "border-[var(--ha-warn)] text-[var(--ha-warn)]")}>{paid ? p.paidStamp : p.unpaidStamp}</div>
        <Logo size={34}/>
        <h1 className="mt-6 text-[22px] font-bold tracking-[.2em]">{p.invoiceTitle}</h1>
        <div className="mt-1 font-mono text-[13px] text-[var(--ha-muted)] print:text-black">{o.invoice_no}</div>
        <div className="mt-6 grid gap-4 text-[13px] sm:grid-cols-2">
          <div><div className="text-[11px] uppercase tracking-wider text-[var(--ha-faint)]">{p.billedTo}</div><div className="mt-1 font-semibold">{o.email ?? account.email}</div>{o.payer_name && <div className="text-[var(--ha-muted)]">{o.payer_name}</div>}</div>
          <div className="sm:text-right"><div className="text-[11px] uppercase tracking-wider text-[var(--ha-faint)]">{p.issued}</div><div className="mt-1">{date(o.created_at)}</div>
            {paid && <><div className="mt-2 text-[11px] uppercase tracking-wider text-[var(--ha-faint)]">{p.paidOn}</div><div className="mt-1">{date(o.reviewed_at)}</div></>}</div>
        </div>
        <table className="mt-8 w-full text-[13px]">
          <thead><tr className="border-b border-[var(--ha-line)] text-left text-[11px] uppercase tracking-wider text-[var(--ha-faint)]"><th className="py-2">{p.item}</th><th className="py-2 text-right">{p.total}</th></tr></thead>
          <tbody>
            <tr className="border-b border-[var(--ha-line)]"><td className="py-3">Hidden Alpha · {plan?.name ?? o.plan}<div className="text-[12px] text-[var(--ha-muted)]">{p.methods[o.method]}{o.period_end && paid ? ` · ${p.period} ${date(o.period_end)}` : ""}</div></td><td className="py-3 text-right tabular-nums">{formatIdr(o.base_idr)}</td></tr>
            {(o.discount_idr ?? 0) > 0 && <tr className="border-b border-[var(--ha-line)] text-[var(--ha-bull)]"><td className="py-2">{locale === "id" ? "Kupon" : "Coupon"} {o.coupon_code}</td><td className="py-2 text-right tabular-nums">−{formatIdr(o.discount_idr ?? 0)}</td></tr>}
            {o.unique_code > 0 && <tr className="border-b border-[var(--ha-line)] text-[var(--ha-muted)]"><td className="py-2">{locale === "id" ? "Kode unik" : "Unique code"}</td><td className="py-2 text-right tabular-nums">{formatIdr(o.unique_code)}</td></tr>}
          </tbody>
          <tfoot><tr><td className="pt-4 text-[14px] font-bold">{p.total}</td><td className="pt-4 text-right text-[18px] font-bold tabular-nums">{orderAmount(o)}</td></tr></tfoot>
        </table>
        {o.tx_ref && <p className="mt-6 break-all font-mono text-[11px] text-[var(--ha-faint)]">TX: {o.tx_ref}</p>}
        <p className="mt-10 text-[11px] leading-5 text-[var(--ha-faint)]">Hidden Alpha · {SUPPORT_EMAIL}</p>
      </article>
    </div>
  </div>;
}
