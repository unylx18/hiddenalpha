"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, ExternalLink, Loader2, RefreshCw, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/components/i18n/provider";
import { PLANS, type PlanId } from "@/lib/billing/plans";
import { orderAmount, type OrderStatus, type PayMethod } from "@/lib/billing/manual";

export type AdminOrder = {
  id: string; invoice_no: string; user_id: string | null; email: string | null; plan: PlanId; method: PayMethod;
  amount_idr: number; amount_usdt: number | string | null; status: OrderStatus; proof_path: string | null;
  payer_name: string | null; payer_note: string | null; tx_ref: string | null; created_at: string; submitted_at: string | null;
  reviewed_at: string | null; reject_reason: string | null; period_end: string | null; membership: string;
};

const when = (iso: string | null) => iso ? new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }) : "—";

/** Admin: review submitted payments and activate plans. */
export default function PaymentsAdmin({ initial }: { initial: AdminOrder[] }) {
  const { t } = useI18n();
  const a = t.adminPay;
  const [rows, setRows] = useState(initial);
  const [tab, setTab] = useState<"submitted" | "all">("submitted");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const { data } = await createClient().rpc("ha_admin_payment_orders", { p_status: null });
    if (data) setRows(data as AdminOrder[]);
  }, []);
  useEffect(() => { const i = window.setInterval(() => { if (document.visibilityState !== "hidden") void load(); }, 30_000); return () => window.clearInterval(i); }, [load]);

  async function proof(path: string) {
    const { data } = await createClient().storage.from("payment-proofs").createSignedUrl(path, 300);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
  }
  async function review(id: string, approve: boolean) {
    setBusy(id + approve); setMsg("");
    const { data, error } = await createClient().rpc("ha_admin_review_payment", { p_order: id, p_approve: approve, p_reason: reasons[id] ?? null });
    setBusy("");
    setMsg(error ? error.message : data === "approved" ? a.approved : data === "rejected" ? a.rejected : String(data));
    await load();
  }

  const shown = tab === "submitted" ? rows.filter(r => r.status === "submitted" || r.status === "awaiting_payment") : rows;
  const pending = rows.filter(r => r.status === "submitted").length;
  return <section className="ha-panel mb-6 overflow-hidden">
    <div className="flex flex-wrap items-center gap-2 border-b border-[var(--ha-line)] px-5 py-3">
      <h2 className="mr-auto text-[15px] font-bold">{a.title} {pending > 0 && <span className="ml-1 rounded-full bg-[var(--ha-bear)] px-2 py-0.5 text-[11px] text-white">{pending}</span>}</h2>
      <div className="ha-seg">
        <button type="button" aria-pressed={tab === "submitted"} onClick={() => setTab("submitted")}>{a.pending}</button>
        <button type="button" aria-pressed={tab === "all"} onClick={() => setTab("all")}>{a.all}</button>
      </div>
      <button type="button" onClick={() => void load()} className="rounded-lg border border-[var(--ha-line)] p-2 text-[var(--ha-muted)]" aria-label="Refresh"><RefreshCw size={14}/></button>
    </div>
    {msg && <p role="status" className="border-b border-[var(--ha-line)] px-5 py-2 text-[12px] text-[var(--ha-cyan)]">{msg}</p>}
    {shown.length === 0 && <p className="px-5 py-6 text-[13px] text-[var(--ha-muted)]">{a.empty}</p>}
    <ul className="divide-y divide-[var(--ha-line)]">
      {shown.map(r => <li key={r.id} className="grid gap-2 px-5 py-3 text-[13px] md:grid-cols-[1.3fr_1fr_auto] md:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><b className="font-mono text-[12px]">{r.invoice_no}</b>
            <span className={"rounded px-1.5 py-0.5 text-[10px] font-bold " + (PLANS[r.plan]?.tier === "vvip" ? "bg-[var(--ha-warn)]/15 text-[var(--ha-warn)]" : "bg-[var(--ha-cyan-soft)] text-[var(--ha-cyan)]")}>{PLANS[r.plan]?.name ?? r.plan}</span>
            <span className="text-[11px] text-[var(--ha-faint)]">{t.pay.status[r.status]}</span></div>
          <div className="mt-0.5 truncate text-[12px] text-[var(--ha-muted)]">{r.email ?? r.user_id} · {t.pay.methods[r.method]} · {r.payer_name ?? "—"}</div>
          {r.payer_note && <div className="text-[12px] text-[var(--ha-faint)]">“{r.payer_note}”</div>}
          {r.tx_ref && <div className="break-all font-mono text-[11px] text-[var(--ha-faint)]">TX {r.tx_ref}</div>}
        </div>
        <div>
          <div className="text-[16px] font-bold tabular-nums">{orderAmount(r)}</div>
          <div className="text-[11px] text-[var(--ha-faint)]">{when(r.submitted_at ?? r.created_at)}{r.status === "approved" && r.period_end ? ` · s/d ${when(r.period_end)}` : ""}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2 md:justify-end">
          {r.proof_path && <button type="button" onClick={() => void proof(r.proof_path!)} className="inline-flex items-center gap-1 rounded-md border border-[var(--ha-line)] px-2 py-1 text-[12px] text-[var(--ha-cyan)]"><ExternalLink size={12}/>{a.proof}</button>}
          {(r.status === "submitted" || r.status === "awaiting_payment" || r.status === "rejected") && <>
            <input value={reasons[r.id] ?? ""} onChange={e => setReasons(x => ({ ...x, [r.id]: e.target.value }))} placeholder={a.rejectReason} className="ha-input w-36 py-1 text-[12px]"/>
            <button type="button" disabled={busy !== ""} onClick={() => void review(r.id, false)} className="inline-flex items-center gap-1 rounded-md border border-[var(--ha-bear-line)] px-2.5 py-1 text-[12px] font-semibold text-[var(--ha-bear)] disabled:opacity-40">{busy === r.id + "false" ? <Loader2 size={12} className="animate-spin"/> : <X size={12}/>}{a.reject}</button>
            <button type="button" disabled={busy !== ""} onClick={() => void review(r.id, true)} className="inline-flex items-center gap-1 rounded-md bg-[var(--ha-bull)] px-2.5 py-1 text-[12px] font-bold text-[#04170e] disabled:opacity-40">{busy === r.id + "true" ? <Loader2 size={12} className="animate-spin"/> : <Check size={12}/>}{a.approve}</button>
          </>}
        </div>
      </li>)}
    </ul>
  </section>;
}
