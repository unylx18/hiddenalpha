"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, Check, CircleCheck, Clock3, Copy, Loader2, MessageCircle, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/components/i18n/provider";
import { PLANS } from "@/lib/billing/plans";
import { canSubmitProof, isExpiredOrder, isOpenOrder, orderAmount, orderAmountRaw, proofKey, type PaymentMethodRow, type PaymentOrder } from "@/lib/billing/manual";
import { localeTag } from "@/lib/i18n/locale";

function CopyButton({ value }: { value: string }) {
  const { t } = useI18n();
  const [done, setDone] = useState(false);
  return <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(value); setDone(true); window.setTimeout(() => setDone(false), 1500); } catch {} }}
    className="inline-flex items-center gap-1 rounded-md border border-[var(--ha-line)] px-2 py-1 text-[11px] font-semibold text-[var(--ha-muted)] hover:text-[var(--ha-cyan)]">
    {done ? <Check size={12}/> : <Copy size={12}/>}{done ? t.pay.copied : t.pay.copy}
  </button>;
}

function Row({ label, value, copy, mono }: { label: string; value: string; copy?: string; mono?: boolean }) {
  return <div className="flex items-center justify-between gap-3 border-b border-[var(--ha-line)] py-2.5 last:border-b-0">
    <span className="text-[12px] text-[var(--ha-faint)]">{label}</span>
    <span className="flex min-w-0 items-center gap-2"><span className={"truncate text-[14px] font-semibold " + (mono ? "font-mono text-[12px]" : "")}>{value}</span>{copy && <CopyButton value={copy}/>}</span>
  </div>;
}

/** One order: where and how much to pay, upload the proof, then wait for the admin. */
export default function PayOrder({ order, method, qrisUrl, userId, email, whatsapp, graceUntil = null }: {
  order: PaymentOrder; method: PaymentMethodRow | null; qrisUrl: string | null; userId: string; email: string; whatsapp: string; graceUntil?: string | null;
}) {
  const { t, locale } = useI18n();
  const p = t.pay;
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [payer, setPayer] = useState("");
  const [note, setNote] = useState("");
  const [tx, setTx] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(0);
  useEffect(() => { const tick = () => setNow(Date.now()); const t0 = window.setTimeout(tick, 0); const i = window.setInterval(tick, 30_000); return () => { window.clearTimeout(t0); window.clearInterval(i); }; }, []);
  // While the admin reviews, refresh now and then so the approval shows up.
  useEffect(() => {
    if (order.status !== "submitted") return;
    const i = window.setInterval(() => router.refresh(), 20_000);
    return () => window.clearInterval(i);
  }, [order.status, router]);

  const plan = PLANS[order.plan];
  const amount = orderAmount(order);
  const when = (iso: string) => new Date(iso).toLocaleString(localeTag(locale), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }) + " WIB";
  const open = now === 0 ? order.status === "awaiting_payment" : isOpenOrder(order, now);
  const expired = now === 0 ? order.status === "expired" : isExpiredOrder(order, now);
  // Show where to pay only while a transfer is still wanted, so nobody pays twice or pays an old bill.
  const payable = open || order.status === "rejected";
  const waHref = whatsapp ? `https://wa.me/${whatsapp}?text=${encodeURIComponent(p.waText(order.invoice_no, amount, email))}` : null;

  async function submit() {
    setError("");
    if (!file && !tx.trim()) { setError(p.needProof); return; }
    setBusy(true);
    const db = createClient();
    let path: string | null = null;
    if (file) {
      if (file.size > 5 * 1024 * 1024) { setError(p.errors.upload); setBusy(false); return; }
      path = proofKey(userId, order.id, file.name);
      const { error: up } = await db.storage.from("payment-proofs").upload(path, file, { contentType: file.type || undefined, upsert: false });
      if (up) { setError(p.errors.upload); setBusy(false); return; }
    }
    const { error: e } = await db.rpc("ha_submit_payment", { p_order: order.id, p_proof_path: path, p_payer_name: payer, p_note: note, p_tx_ref: tx });
    if (e) { setError(p.errors.generic); setBusy(false); return; }
    router.refresh();
    setBusy(false);
  }

  async function cancel() {
    setBusy(true);
    await createClient().rpc("ha_cancel_payment", { p_order: order.id });
    router.push("/billing");
  }

  return <div className="space-y-4">
    <Link href="/billing" className="inline-flex items-center gap-1 text-[12px] text-[var(--ha-muted)] hover:text-[var(--ha-ink)]"><ArrowLeft size={14}/>{t.billing.title}</Link>

    <section className="ha-panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">{plan?.name}</div>
          <div className={"mt-0.5 text-[13px] font-semibold " + (order.status === "approved" ? "text-[var(--ha-bull)]" : order.status === "rejected" ? "text-[var(--ha-bear)]" : order.status === "submitted" ? "text-[var(--ha-cyan)]" : "text-[var(--ha-warn)]")}>
            {expired ? p.status.expired : p.status[order.status]}
          </div>
        </div>
        {order.status === "approved" && <Link href={`/billing/invoice/${order.id}`} className="ha-btn-ghost">{p.viewInvoice}</Link>}
      </div>

      {order.status === "approved" && order.period_end && <p className="mt-3 flex items-start gap-2 rounded-lg border border-[var(--ha-bull-line)] bg-[var(--ha-bull-soft)] px-3 py-2.5 text-[13px] text-[var(--ha-bull)]"><CircleCheck size={16} className="mt-0.5 shrink-0"/>{p.approvedBody(when(order.period_end))}</p>}
      {order.status === "submitted" && <div className="mt-3 space-y-3 rounded-lg border border-[var(--ha-cyan)]/30 bg-[var(--ha-cyan-soft)] px-3 py-3 text-[13px] text-[var(--ha-ink)]">
        <p className="flex items-start gap-2 font-semibold text-[var(--ha-cyan)]"><Clock3 size={16} className="mt-0.5 shrink-0"/>{p.waitingTitle}</p>
        <ol className="grid gap-2 sm:grid-cols-3">
          {[p.stepSent, p.stepReview, p.stepActive].map((label, i) => <li key={label} className="flex items-center gap-2 text-[12px]">
            <span className={"flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold " + (i === 0 ? "bg-[var(--ha-bull)] text-[#03121c]" : i === 1 ? "bg-[var(--ha-cyan)] text-[#03121c]" : "border border-[var(--ha-line-strong)] text-[var(--ha-faint)]")}>{i === 0 ? <Check size={11} strokeWidth={3}/> : i + 1}</span>
            {label}
          </li>)}
        </ol>
        <p className="text-[12px] leading-5 text-[var(--ha-muted)]">{p.submittedBody}</p>
        <p className="text-[12px] leading-5">{graceUntil && now > 0 && Date.parse(graceUntil) > now ? p.graceUntil(when(graceUntil)) : p.graceNote}</p>
        {waHref && <a href={waHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-bold text-[var(--ha-cyan)]"><MessageCircle size={14}/>{p.contactAdmin}</a>}
      </div>}
      {order.status === "rejected" && <p className="mt-3 rounded-lg border border-[var(--ha-bear-line)] bg-[var(--ha-bear-soft)] px-3 py-2.5 text-[13px] text-[var(--ha-bear)]">{p.rejectedBody(order.reject_reason ?? "-")}</p>}

      {expired && <div className="mt-3 rounded-lg border border-[var(--ha-warn)]/40 px-3 py-2.5 text-[13px] leading-5 text-[var(--ha-ink)]">
        <p>{p.expiredBody}</p>
        <Link href="/billing" className="mt-2 inline-block font-bold text-[var(--ha-cyan)] underline underline-offset-2">{p.newOrder}</Link>
      </div>}

      <div className="mt-4 rounded-xl border border-[var(--ha-line-strong)] bg-[var(--ha-bg)] p-4 text-center">
        <div className="text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">{p.amount}</div>
        <div className="mt-1 flex items-center justify-center gap-2">
          <span className="text-[30px] font-bold tabular-nums">{amount}</span><CopyButton value={orderAmountRaw(order)}/>
        </div>
        {payable && <p className="mx-auto mt-1 max-w-sm text-[11px] leading-5 text-[var(--ha-warn)]">{order.method === "usdt" ? p.exactUsdt : p.exactAmount}</p>}
        {open && <p className="mt-1 text-[11px] text-[var(--ha-faint)]">{p.expiresIn(when(order.expires_at))}</p>}
      </div>

      {payable && method && <div className="mt-4">
        {order.method === "qris" && (qrisUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={qrisUrl} alt={p.qrisAlt} className="mx-auto w-full max-w-[300px] rounded-xl bg-white p-3"/>
          : <p className="text-center text-[13px] text-[var(--ha-muted)]">{p.noMethods}</p>)}
        {order.method === "bank" && <div className="rounded-xl border border-[var(--ha-line)] px-4 py-1">
          <Row label={p.bankTo} value={method.bank_name ?? "-"}/>
          <Row label={t.adminPay.accountNumber} value={method.account_number ?? "-"} copy={method.account_number ?? undefined} mono/>
          <Row label={t.adminPay.accountName} value={method.account_name ?? "-"}/>
        </div>}
        {order.method === "usdt" && <div className="rounded-xl border border-[var(--ha-line)] px-4 py-1">
          <Row label={p.network} value={method.network ?? "BNB Smart Chain (BEP20)"}/>
          <Row label={p.usdtTo} value={method.address ?? "-"} copy={method.address ?? undefined} mono/>
        </div>}
        {method.instructions && <p className="mt-2 whitespace-pre-line text-[12px] leading-5 text-[var(--ha-muted)]">{method.instructions}</p>}
      </div>}
    </section>

    {canSubmitProof(order) && <section className="ha-panel space-y-3 p-5">
      <h2 className="text-[15px] font-bold">{p.proof}</h2>
      <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[var(--ha-line-strong)] px-4 py-6 text-center text-[13px] text-[var(--ha-muted)] hover:border-[var(--ha-cyan)]">
        <Upload size={18}/>{file ? <b className="text-[var(--ha-ink)]">{file.name}</b> : p.proofHint}
        <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" className="sr-only" onChange={e => setFile(e.target.files?.[0] ?? null)}/>
      </label>
      <input value={payer} onChange={e => setPayer(e.target.value)} placeholder={p.payerName} maxLength={120} className="ha-input w-full"/>
      {order.method === "usdt" && <input value={tx} onChange={e => setTx(e.target.value)} placeholder={p.txHash} maxLength={200} className="ha-input w-full font-mono text-[12px]"/>}
      <textarea value={note} onChange={e => setNote(e.target.value)} placeholder={p.note} maxLength={500} rows={2} className="ha-input w-full"/>
      <button type="button" onClick={submit} disabled={busy} className="ha-btn-primary w-full justify-center py-3 text-[14px] disabled:opacity-50">
        {busy && <Loader2 size={16} className="animate-spin"/>}{busy ? p.submitting : p.submit}
      </button>
      {error && <p role="alert" className="text-[12px] text-[var(--ha-bear)]">{error}</p>}
    </section>}

    <div className="flex flex-wrap items-center justify-between gap-2">
      {waHref && <a href={waHref} target="_blank" rel="noopener noreferrer" className="ha-btn-ghost"><MessageCircle size={15}/>{p.contactAdmin}</a>}
      {open && <button type="button" onClick={cancel} disabled={busy} className="text-[12px] font-semibold text-[var(--ha-faint)] hover:text-[var(--ha-bear)]">{p.cancel}</button>}
    </div>
  </div>;
}
