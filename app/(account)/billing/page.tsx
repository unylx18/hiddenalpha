import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, CircleAlert, CircleCheck } from "lucide-react";
import { getAccount } from "@/lib/auth/account";
import { createClient } from "@/lib/supabase/server";
import { PLANS, formatIdr, tierLabel } from "@/lib/billing/plans";
import RedeemCode from "@/components/account/redeem-code";
import PaymentWatcher from "@/components/account/payment-watcher";
import { AuthShell } from "@/components/auth/auth-shell";
import { SUPPORT_EMAIL } from "@/components/legal/legal-page";
import CheckoutButton from "@/components/account/checkout-button";
import { dictionary } from "@/lib/i18n/dictionary";
import { localeTag } from "@/lib/i18n/locale";
import { getLocale } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const account = await getAccount();
  const locale = account?.locale ?? await getLocale();
  return { title: dictionary[locale].billing.metaTitle };
}

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ reason?: string; status?: string }> }) {
  const { reason, status } = await searchParams;
  const account = await getAccount();
  if (!account) redirect("/login?next=/billing");
  const locale = account.locale ?? await getLocale();
  const t = dictionary[locale];
  const b = t.billing;
  const supabase = await createClient();
  const { data: payments } = await supabase.from("payments")
    .select("id,plan,amount,status,paid_at,created_at,invoice_url,payment_method")
    .order("created_at", { ascending: false }).limit(12);
  const a = account.access;
  const paymentsLive = Boolean(process.env.XENDIT_SECRET_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.XENDIT_CALLBACK_TOKEN);
  const whatsapp = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP ?? "").replace(/\D/g, "");
  const fmtDate = (iso: string | null) => iso
    ? new Date(iso).toLocaleDateString(localeTag(locale), { day: "numeric", month: "short", year: "numeric" }) : "—";
  const planLabel = a.tier === "trial" ? t.nav.trial : a.tier === "lifetime" ? t.nav.lifetime : a.tier === "none" ? t.nav.none : tierLabel(a.tier);
  const mailHref = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(b.mailSubject)}&body=${encodeURIComponent(b.mailBody(account.email))}`;
  const waHref = whatsapp
    ? `https://wa.me/${whatsapp}?text=${encodeURIComponent(b.waText(account.email))}`
    : mailHref;

  return <AuthShell wide title={b.title} subtitle={account.email}>
    {status === "success" && <PaymentWatcher/>}
    {status === "paid" && <p role="status" className="mb-4 flex items-center gap-2 rounded-lg border border-[var(--ha-bull-line)] bg-[var(--ha-bull-soft)] px-4 py-3 text-[13px] text-[var(--ha-bull)]">
      <CircleCheck size={16}/> {b.paid}</p>}
    {status === "failed" && <p role="alert" className="mb-4 rounded-lg border border-[var(--ha-bear-line)] bg-[var(--ha-bear-soft)] px-4 py-3 text-[13px] text-[var(--ha-bear)]">{b.failed}</p>}
    {reason === "expired" && !a.hasAccess && <p role="alert" className="mb-4 flex items-center gap-2 rounded-lg border border-[var(--ha-warn)]/40 px-4 py-3 text-[13px] text-[var(--ha-warn)]">
      <CircleAlert size={16}/> {b.expired}</p>}

    <section className="ha-panel mb-5 flex flex-wrap items-center justify-between gap-4 p-5">
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">{b.current}</div>
        <div className="mt-1 text-[20px] font-bold">{planLabel} {account.membership === "vvip" && <span className="ml-1 rounded-full bg-[var(--ha-warn)]/15 px-2 py-0.5 text-[11px] font-bold text-[var(--ha-warn)]">VVIP</span>}</div>
        <div className="mt-1 text-[13px] text-[var(--ha-muted)]">
          {a.tier === "lifetime" ? <>{b.lifetime}</> : a.hasAccess ? <>{a.tier === "trial" ? b.ends : b.activeUntil} {fmtDate(a.endsAt)} · {b.daysLeft(a.daysLeft ?? 0)}</> : <>{b.endedOn(fmtDate(a.endsAt))}</>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href="/account" className="ha-btn-ghost">{b.account}</Link>
        {a.hasAccess && <Link href="/terminal" className="ha-btn-ghost">{b.openTerminal} <ArrowRight size={15}/></Link>}
      </div>
    </section>

    <section className="ha-panel mb-5 grid gap-4 p-5 sm:grid-cols-2">
      <div><h2 className="text-[15px] font-bold">VIP {account.membership === "vip" && <span className="ml-1 text-[10px] text-[var(--ha-cyan)]">• {locale === "id" ? "AKTIF" : "ACTIVE"}</span>}</h2><p className="mt-1 text-[13px] leading-6 text-[var(--ha-muted)]">{locale === "id" ? "Radar, terminal, sinyal, Private Analyst dan fitur standar. Harga bulanan dan tahunan tetap sama." : "Radar, terminal, signals, Private Analyst and standard features. Monthly and annual prices are unchanged."}</p></div>
      <div className="rounded-xl border border-[var(--ha-warn)]/40 p-3"><h2 className="text-[15px] font-bold text-[var(--ha-warn)]">VVIP {account.membership === "vvip" && <span className="text-[10px]">• {locale === "id" ? "AKTIF" : "ACTIVE"}</span>}</h2><p className="mt-1 text-[13px] leading-6 text-[var(--ha-muted)]">{locale === "id" ? "Semua fitur VIP + Public Chat eksklusif. Aktivasi melalui admin; belum tersedia untuk pembelian mandiri." : "All VIP features + exclusive Public Chat. Admin activation; self-service purchase is not yet available."}</p>{account.membership === "vvip" && account.vvipUntil && <p className="mt-2 text-[12px] text-[var(--ha-warn)]">{locale === "id" ? "Grant sampai" : "Grant until"} {fmtDate(account.vvipUntil)}</p>}</div>
    </section>
    <div className="mb-5"><RedeemCode/></div>

    {a.tier !== "lifetime" && <section className="grid gap-4 md:grid-cols-2">
      {(["monthly", "yearly"] as const).map(id => {
        const p = PLANS[id];
        const label = a.tier === id ? b.renew : a.hasAccess && a.tier !== "trial" ? b.switchPlan : b.choose;
        return <div key={id} className={"ha-panel relative p-5 " + (id === "yearly" ? "border-[var(--ha-line-strong)] shadow-[0_0_0_1px_rgba(34,200,245,.25)]" : "")}>
          {id === "yearly" && <span className="absolute right-4 top-4 rounded-full bg-[var(--ha-cyan-soft)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--ha-cyan)]">{b.bestValue}</span>}
          <div className="text-[14px] font-semibold text-[var(--ha-muted)]">{p.name}</div>
          <div className="mt-2 text-[30px] font-bold tabular-nums">{formatIdr(p.priceIdr)}<span className="text-[14px] font-medium text-[var(--ha-faint)]">/{id === "yearly" ? b.perYear : b.perMonth}</span></div>
          <div className="mt-1 text-[12px] text-[var(--ha-faint)]">{id === "yearly" ? b.yearlyNote(formatIdr(Math.round(p.priceIdr / 12))) : b.monthlyNote}</div>
          <div className="mt-5">
            {paymentsLive
              ? <CheckoutButton plan={id} enabled label={label}/>
              : <a href={waHref} className="ha-btn-primary w-full justify-center py-3 text-[14px]">{b.contactCta}</a>}
          </div>
          {paymentsLive && <p className="mt-3 text-[11px] leading-5 text-[var(--ha-faint)]">{b.checkoutOn}</p>}
        </div>;
      })}
    </section>}
    {a.tier !== "lifetime" && !paymentsLive && <div className="ha-panel mt-4 p-5 text-center">
      <p className="text-[14px] font-semibold">{b.preparingTitle}</p>
      <p className="mx-auto mt-1 max-w-xl text-[13px] leading-6 text-[var(--ha-muted)]">{b.preparingBody}</p>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {whatsapp && <a href={waHref} target="_blank" rel="noopener noreferrer" className="ha-btn-primary">{b.whatsapp}</a>}
        <a href={mailHref} className={whatsapp ? "ha-btn-ghost" : "ha-btn-primary"}>{whatsapp ? SUPPORT_EMAIL : b.contactCta}</a>
      </div>
    </div>}

    {payments && payments.length > 0 && <section className="ha-panel mt-5 overflow-hidden">
      <h2 className="border-b border-[var(--ha-line)] px-5 py-3 text-[13px] font-bold">{b.history}</h2>
      <table className="w-full text-left text-[13px]">
        <tbody>{payments.map(p => <tr key={p.id} className="border-b border-[var(--ha-line)] last:border-b-0">
          <td className="px-5 py-3 text-[var(--ha-muted)]">{fmtDate(p.paid_at ?? p.created_at)}</td>
          <td className="px-5 py-3">{PLANS[p.plan as "monthly" | "yearly"]?.name ?? p.plan}</td>
          <td className="px-5 py-3 tabular-nums">{formatIdr(p.amount)}</td>
          <td className="px-5 py-3">{p.status === "PAID" ? <span className="text-[var(--ha-bull)]">{b.paidStatus}{p.payment_method ? ` · ${p.payment_method}` : ""}</span>
            : p.status === "PENDING" && p.invoice_url ? <a href={p.invoice_url} className="text-[var(--ha-cyan)] underline">{b.awaiting}</a>
            : <span className="text-[var(--ha-faint)]">{p.status === "EXPIRED" ? b.paymentExpired : p.status === "FAILED" ? b.paymentFailed : p.status.toLowerCase()}</span>}</td>
        </tr>)}</tbody>
      </table>
    </section>}

    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-[12px] text-[var(--ha-faint)]">
      <span>{b.support}</span>
      <form action="/auth/signout" method="post"><button className="font-semibold text-[var(--ha-muted)] hover:text-[var(--ha-ink)]">{b.logOut}</button></form>
    </div>
  </AuthShell>;
}
