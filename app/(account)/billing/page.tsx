import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, CircleAlert, CircleCheck } from "lucide-react";
import { getAccount } from "@/lib/auth/account";
import { createClient } from "@/lib/supabase/server";
import { PLANS, formatIdr } from "@/lib/billing/plans";
import { AuthShell } from "@/components/auth/auth-shell";
import CheckoutButton from "@/components/account/checkout-button";

export const metadata: Metadata = { title: "Plan & billing" };

const fmtDate = (iso: string | null) => iso
  ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—";

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ reason?: string; status?: string }> }) {
  const { reason, status } = await searchParams;
  const account = await getAccount();
  if (!account) redirect("/login?next=/billing");
  const supabase = await createClient();
  const { data: payments } = await supabase.from("payments")
    .select("id,plan,amount,status,paid_at,created_at,invoice_url,payment_method")
    .order("created_at", { ascending: false }).limit(12);
  const a = account.access;
  const paymentsLive = Boolean(process.env.XENDIT_SECRET_KEY);

  return <AuthShell wide title="Plan & billing" subtitle={account.email}>
    {status === "success" && <p role="status" className="mb-4 flex items-center gap-2 rounded-lg border border-[var(--ha-bull-line)] bg-[var(--ha-bull-soft)] px-4 py-3 text-[13px] text-[var(--ha-bull)]">
      <CircleCheck size={16}/> Payment received. Your plan activates as soon as the payment provider confirms it (usually under a minute).</p>}
    {status === "failed" && <p role="alert" className="mb-4 rounded-lg border border-[var(--ha-bear-line)] bg-[var(--ha-bear-soft)] px-4 py-3 text-[13px] text-[var(--ha-bear)]">The payment was not completed. You have not been charged.</p>}
    {reason === "expired" && !a.hasAccess && <p role="alert" className="mb-4 flex items-center gap-2 rounded-lg border border-[var(--ha-warn)]/40 px-4 py-3 text-[13px] text-[var(--ha-warn)]">
      <CircleAlert size={16}/> Your trial or plan has ended. Choose a plan to keep using the terminal and signals.</p>}

    <section className="ha-panel mb-5 flex flex-wrap items-center justify-between gap-4 p-5">
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">Current plan</div>
        <div className="mt-1 text-[20px] font-bold">
          {a.tier === "trial" ? "Free trial" : a.tier === "none" ? "No active plan" : PLANS[a.tier].name}
        </div>
        <div className="mt-1 text-[13px] text-[var(--ha-muted)]">
          {a.hasAccess ? <>{a.tier === "trial" ? "Ends" : "Paid through"} {fmtDate(a.endsAt)} · {a.daysLeft} day{a.daysLeft === 1 ? "" : "s"} left</> : <>Ended {fmtDate(a.endsAt)}</>}
        </div>
      </div>
      {a.hasAccess && <Link href="/terminal" className="ha-btn-ghost">Open terminal <ArrowRight size={15}/></Link>}
    </section>

    <section className="grid gap-4 md:grid-cols-2">
      {(["monthly", "yearly"] as const).map(id => {
        const p = PLANS[id];
        return <div key={id} className={"ha-panel relative p-5 " + (id === "yearly" ? "border-[var(--ha-line-strong)] shadow-[0_0_0_1px_rgba(34,200,245,.25)]" : "")}>
          {id === "yearly" && <span className="absolute right-4 top-4 rounded-full bg-[var(--ha-cyan-soft)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--ha-cyan)]">Best value</span>}
          <div className="text-[14px] font-semibold text-[var(--ha-muted)]">{p.name}</div>
          <div className="mt-2 text-[30px] font-bold tabular-nums">{formatIdr(p.priceIdr)}<span className="text-[14px] font-medium text-[var(--ha-faint)]">/{id === "yearly" ? "year" : "month"}</span></div>
          <div className="mt-1 text-[12px] text-[var(--ha-faint)]">{p.note}{id === "yearly" ? ` · ${formatIdr(Math.round(p.priceIdr / 12))}/month` : ""}</div>
          <div className="mt-5"><CheckoutButton plan={id} enabled={paymentsLive} label={a.tier === id ? "Extend" : a.hasAccess && a.tier !== "trial" ? "Switch / extend" : "Choose plan"}/></div>
          <p className="mt-3 text-[11px] leading-5 text-[var(--ha-faint)]">Pay with QRIS, bank virtual account, e-wallet or card via Xendit. Paying early adds time on top of what you have left.</p>
        </div>;
      })}
    </section>
    {!paymentsLive && <p className="mt-4 text-center text-[12px] text-[var(--ha-warn)]">Online payment is being set up. Your trial keeps full access in the meantime.</p>}

    {payments && payments.length > 0 && <section className="ha-panel mt-5 overflow-hidden">
      <h2 className="border-b border-[var(--ha-line)] px-5 py-3 text-[13px] font-bold">Payment history</h2>
      <table className="w-full text-left text-[13px]">
        <tbody>{payments.map(p => <tr key={p.id} className="border-b border-[var(--ha-line)] last:border-b-0">
          <td className="px-5 py-3 text-[var(--ha-muted)]">{fmtDate(p.paid_at ?? p.created_at)}</td>
          <td className="px-5 py-3">{PLANS[p.plan as "monthly" | "yearly"]?.name ?? p.plan}</td>
          <td className="px-5 py-3 tabular-nums">{formatIdr(p.amount)}</td>
          <td className="px-5 py-3">{p.status === "PAID" ? <span className="text-[var(--ha-bull)]">Paid{p.payment_method ? ` · ${p.payment_method}` : ""}</span>
            : p.status === "PENDING" && p.invoice_url ? <a href={p.invoice_url} className="text-[var(--ha-cyan)] underline">Awaiting payment</a>
            : <span className="text-[var(--ha-faint)]">{p.status.toLowerCase()}</span>}</td>
        </tr>)}</tbody>
      </table>
    </section>}

    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-[12px] text-[var(--ha-faint)]">
      <span>Questions about billing? Reply to any payment email or contact support.</span>
      <form action="/auth/signout" method="post"><button className="font-semibold text-[var(--ha-muted)] hover:text-[var(--ha-ink)]">Sign out</button></form>
    </div>
  </AuthShell>;
}
