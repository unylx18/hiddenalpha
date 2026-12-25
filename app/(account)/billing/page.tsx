import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, CircleAlert, Receipt } from "lucide-react";
import { getAccount } from "@/lib/auth/account";
import { createClient } from "@/lib/supabase/server";
import { PLANS, formatAccessLeft, tierLabel } from "@/lib/billing/plans";
import { xenditCheckoutEnabled } from "@/lib/billing/xendit-config";
import { ORDER_COLUMNS, isOpenOrder, orderAmount, type PaymentMethodRow, type PaymentOrder } from "@/lib/billing/manual";
import RedeemCode from "@/components/account/redeem-code";
import PlanPicker from "@/components/account/plan-picker";
import { FeatureTable } from "@/components/account/upgrade-wall";
import { AuthShell } from "@/components/auth/auth-shell";
import { SUPPORT_EMAIL } from "@/components/legal/legal-page";
import { dictionary } from "@/lib/i18n/dictionary";
import { localeTag } from "@/lib/i18n/locale";
import { getLocale } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const account = await getAccount();
  const locale = account?.locale ?? await getLocale();
  return { title: dictionary[locale].billing.metaTitle };
}

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ reason?: string; tier?: string }> }) {
  const { reason, tier } = await searchParams;
  const account = await getAccount();
  if (!account) redirect("/login?next=/billing");
  const locale = account.locale ?? await getLocale();
  const t = dictionary[locale];
  const b = t.billing;
  const p = t.pay;
  const supabase = await createClient();
  const [{ data: methods }, { data: orders }] = await Promise.all([
    supabase.from("payment_methods").select("method,enabled,label,bank_name,account_name,account_number,network,address,qris_path,usdt_rate_idr,instructions"),
    supabase.from("payment_orders").select(ORDER_COLUMNS).eq("user_id", account.userId).order("created_at", { ascending: false }).limit(20),
  ]);
  const list = (orders ?? []) as PaymentOrder[];
  const open = list.find(o => isOpenOrder(o) || o.status === "submitted");
  const a = account.access;
  const whatsapp = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP ?? "").replace(/\D/g, "");
  const fmtDate = (iso: string | null) => iso
    ? new Date(iso).toLocaleDateString(localeTag(locale), { day: "numeric", month: "short", year: "numeric" }) : "—";
  const planLabel = a.tier === "trial" ? t.nav.trial : a.tier === "lifetime" ? t.nav.lifetime : a.tier === "none" ? t.nav.none : tierLabel(a.tier).replace(/^VIP/, account.membership === "vvip" ? "VVIP" : "VIP");
  const enabled = ((methods ?? []) as PaymentMethodRow[]).filter(m => m.enabled).map(m => m.method);
  const statusTone: Record<string, string> = {
    approved: "text-[var(--ha-bull)]", submitted: "text-[var(--ha-cyan)]", awaiting_payment: "text-[var(--ha-warn)]", rejected: "text-[var(--ha-bear)]",
  };

  return <AuthShell wide title={b.title} subtitle={account.email}>
    {(reason === "expired" && !a.hasAccess) && <p role="alert" className="mb-4 flex items-center gap-2 rounded-lg border border-[var(--ha-warn)]/40 px-4 py-3 text-[13px] text-[var(--ha-warn)]">
      <CircleAlert size={16}/> {b.expired}</p>}

    <section className="ha-panel mb-5 flex flex-wrap items-center justify-between gap-4 p-5">
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">{b.current}</div>
        <div className="mt-1 text-[20px] font-bold">{planLabel} {account.membership === "vvip" && <span className="ml-1 rounded-full bg-[var(--ha-warn)]/15 px-2 py-0.5 text-[11px] font-bold text-[var(--ha-warn)]">VVIP</span>}</div>
        <div className="mt-1 text-[13px] text-[var(--ha-muted)]">
          {a.tier === "lifetime" ? <>{b.lifetime}</> : a.hasAccess ? <>{a.tier === "trial" ? b.ends : b.activeUntil} {fmtDate(a.endsAt)} · <b className="text-[var(--ha-ink)]">{formatAccessLeft(a, locale)}</b></> : <>{a.endsAt ? b.endedOn(fmtDate(a.endsAt)) : t.nav.none}</>}
          {account.membership === "vvip" && account.vvipUntil && <> · VVIP {b.activeUntil.toLowerCase()} {fmtDate(account.vvipUntil)}</>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href="/account" className="ha-btn-ghost">{b.account}</Link>
        <Link href="/radar" className="ha-btn-ghost">{t.nav.radar} <ArrowRight size={15}/></Link>
      </div>
    </section>

    {open && <Link href={`/billing/pay/${open.id}`} className="mb-5 flex items-center gap-3 rounded-xl border border-[var(--ha-cyan)]/40 bg-[var(--ha-cyan-soft)] px-4 py-3 text-[13px] text-[var(--ha-cyan)]">
      <Receipt size={16}/><span className="flex-1">{p.invoice} <b>{open.invoice_no}</b> · {PLANS[open.plan]?.name} · {orderAmount(open)} · {p.status[open.status]}</span><ArrowRight size={15}/>
    </Link>}

    {a.tier === "trial" && a.hasAccess && <p className="mb-4 rounded-xl border border-[var(--ha-cyan)]/40 bg-[var(--ha-cyan-soft)] px-4 py-3 text-[13px] text-[var(--ha-ink)]">
      {t.banner.welcome} <b>{formatAccessLeft(a, locale)}</b>
    </p>}

    {!a.hasAccess && <div className="mb-5"><RedeemCode ask/></div>}

    <PlanPicker methods={enabled} lifetime={a.tier === "lifetime"} initialTier={tier === "vvip" || account.membership === "vip" && a.tier !== "trial" ? "vvip" : "vip"} whatsapp={whatsapp} online={xenditCheckoutEnabled()}/>

    <FeatureTable className="mt-5"/>

    {list.length > 0 && <section className="ha-panel mt-5 overflow-x-auto">
      <h2 className="border-b border-[var(--ha-line)] px-5 py-3 text-[13px] font-bold">{p.history}</h2>
      <table className="w-full min-w-[560px] text-left text-[13px]">
        <tbody>{list.map(o => <tr key={o.id} className="border-b border-[var(--ha-line)] last:border-b-0">
          <td className="px-5 py-3 text-[var(--ha-muted)]">{fmtDate(o.created_at)}</td>
          <td className="px-5 py-3 font-mono text-[12px]">{o.invoice_no}</td>
          <td className="px-5 py-3">{PLANS[o.plan]?.name ?? o.plan}</td>
          <td className="px-5 py-3 tabular-nums">{orderAmount(o)}</td>
          <td className={"px-5 py-3 " + (statusTone[o.status] ?? "text-[var(--ha-faint)]")}>{o.status === "awaiting_payment" && !isOpenOrder(o) ? p.status.expired : p.status[o.status]}</td>
          <td className="px-5 py-3 text-right">
            {o.status === "approved"
              ? <Link href={`/billing/invoice/${o.id}`} className="text-[var(--ha-cyan)] underline">{p.viewInvoice}</Link>
              : <Link href={`/billing/pay/${o.id}`} className="text-[var(--ha-cyan)] underline">{p.open}</Link>}
          </td>
        </tr>)}</tbody>
      </table>
    </section>}

    {a.hasAccess && <div className="mt-5"><RedeemCode/></div>}

    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-[12px] text-[var(--ha-faint)]">
      <span>{b.support} {whatsapp ? <a href={`https://wa.me/${whatsapp}`} className="text-[var(--ha-cyan)] underline" target="_blank" rel="noopener noreferrer">WhatsApp</a> : <a href={`mailto:${SUPPORT_EMAIL}`} className="text-[var(--ha-cyan)] underline">{SUPPORT_EMAIL}</a>}</span>
      <form action="/auth/signout" method="post"><button className="font-semibold text-[var(--ha-muted)] hover:text-[var(--ha-ink)]">{b.logOut}</button></form>
    </div>
  </AuthShell>;
}
