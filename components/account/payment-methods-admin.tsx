"use client";

import { useState } from "react";
import { Check, Loader2, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useI18n } from "@/components/i18n/provider";
import type { PaymentMethodRow } from "@/lib/billing/manual";

/** Admin: QRIS image, bank account and USDT address shown to customers. */
export default function PaymentMethodsAdmin({ initial, assetBase }: { initial: PaymentMethodRow[]; assetBase: string }) {
  const { t } = useI18n();
  const a = t.adminPay;
  const [rows, setRows] = useState(initial);
  const [busy, setBusy] = useState("");
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const set = (method: string, patch: Partial<PaymentMethodRow>) => setRows(rs => rs.map(r => r.method === method ? { ...r, ...patch } : r));

  async function save(r: PaymentMethodRow) {
    setBusy(r.method); setError(""); setSaved("");
    const { error: e } = await createClient().from("payment_methods").update({
      enabled: r.enabled, bank_name: r.bank_name, account_name: r.account_name, account_number: r.account_number,
      network: r.network, address: r.address, qris_path: r.qris_path, instructions: r.instructions,
      usdt_rate_idr: r.usdt_rate_idr === null || r.usdt_rate_idr === "" ? null : Number(r.usdt_rate_idr), updated_at: new Date().toISOString(),
    }).eq("method", r.method);
    setBusy("");
    if (e) setError(e.message); else setSaved(r.method);
  }
  async function uploadQris(file: File) {
    setBusy("qris-upload"); setError("");
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `qris-${Date.now()}.${ext}`;
    const { error: e } = await createClient().storage.from("payment-assets").upload(path, file, { contentType: file.type });
    setBusy("");
    if (e) { setError(e.message); return; }
    set("qris", { qris_path: path });
  }

  const field = (r: PaymentMethodRow, key: keyof PaymentMethodRow, label: string, mono = false) =>
    <label className="grid gap-1 text-[11px] text-[var(--ha-faint)]">{label}
      <input value={(r[key] as string | number | null) ?? ""} onChange={e => set(r.method, { [key]: e.target.value } as Partial<PaymentMethodRow>)} className={"ha-input py-1.5 text-[13px] " + (mono ? "font-mono" : "")}/>
    </label>;

  return <section className="ha-panel mb-6 p-5">
    <h2 className="text-[15px] font-bold">{a.methodsTitle}</h2>
    {error && <p role="alert" className="mt-2 text-[12px] text-[var(--ha-bear)]">{error}</p>}
    <div className="mt-4 grid gap-4 lg:grid-cols-3">
      {rows.map(r => <div key={r.method} className="rounded-xl border border-[var(--ha-line)] p-4">
        <div className="flex items-center justify-between">
          <b className="text-[14px]">{t.pay.methods[r.method]}</b>
          <label className="flex items-center gap-1.5 text-[12px]"><input type="checkbox" checked={r.enabled} onChange={e => set(r.method, { enabled: e.target.checked })}/>{a.enabled}</label>
        </div>
        <div className="mt-3 grid gap-2">
          {r.method === "qris" && <>
            {r.qris_path && <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`${assetBase}/${r.qris_path}`} alt="QRIS" className="w-40 rounded-lg bg-white p-2"/>
            </>}
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-[var(--ha-cyan)]">{busy === "qris-upload" ? <Loader2 size={13} className="animate-spin"/> : <Upload size={13}/>}{a.qrisUpload}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={e => { const f = e.target.files?.[0]; if (f) void uploadQris(f); }}/></label>
          </>}
          {r.method === "bank" && <>{field(r, "bank_name", a.bankName)}{field(r, "account_number", a.accountNumber, true)}{field(r, "account_name", a.accountName)}</>}
          {r.method === "usdt" && <>{field(r, "network", a.network)}{field(r, "address", a.address, true)}{field(r, "usdt_rate_idr", a.rate)}</>}
          <label className="grid gap-1 text-[11px] text-[var(--ha-faint)]">{a.instructions}
            <textarea rows={2} value={r.instructions ?? ""} onChange={e => set(r.method, { instructions: e.target.value })} className="ha-input py-1.5 text-[13px]"/></label>
          <button type="button" onClick={() => void save(r)} disabled={busy !== ""} className="ha-btn-primary mt-1 justify-center py-2 text-[13px] disabled:opacity-50">
            {busy === r.method ? <Loader2 size={14} className="animate-spin"/> : saved === r.method ? <Check size={14}/> : null}{saved === r.method ? a.saved : a.save}</button>
        </div>
      </div>)}
    </div>
  </section>;
}
