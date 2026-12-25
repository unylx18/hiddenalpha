"use client";

import { useState } from "react";
import { Copy, Loader2, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export type CouponRow = { code: string; kind: "percent" | "free_days"; value: number; tier: "any" | "vip" | "vvip"; max_uses: number; uses: number;
  expires_at: string | null; active: boolean; note: string | null; created_at: string };

const label = (c: Pick<CouponRow, "kind" | "value" | "tier">) => c.kind === "percent"
  ? `Diskon ${c.value}%${c.tier === "any" ? "" : ` (${c.tier.toUpperCase()})`}`
  : `Gratis ${c.value} hari ${c.tier.toUpperCase()}`;

/** Admin: named promo codes for social media (discount at checkout, or free days). */
export default function CouponAdmin({ initial }: { initial: CouponRow[] }) {
  const [rows, setRows] = useState(initial);
  const [code, setCode] = useState(""), [kind, setKind] = useState<"percent" | "free_days">("free_days");
  const [value, setValue] = useState(3), [tier, setTier] = useState<"any" | "vip" | "vvip">("vip");
  const [maxUses, setMaxUses] = useState(50), [days, setDays] = useState(7), [note, setNote] = useState("");
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  const db = () => createClient();
  const reload = async () => { const { data } = await db().rpc("ha_admin_coupons"); if (data) setRows(data as CouponRow[]); };

  async function save() {
    setBusy(true); setMsg("");
    const t = kind === "free_days" && tier === "any" ? "vip" : tier;
    const { data, error } = await db().rpc("ha_admin_save_coupon", { p_code: code, p_kind: kind, p_value: value, p_tier: t,
      p_max_uses: maxUses, p_expires_days: days, p_note: note, p_active: true });
    setBusy(false);
    if (error) { setMsg(/check|violates/i.test(error.message) ? "Kode 3–24 huruf/angka, diskon 1–90%, hari gratis 1–365 (VIP/VVIP)." : error.message); return; }
    setMsg(`Kupon ${data} tersimpan.`); setCode(""); await reload();
  }
  async function toggle(c: CouponRow) { await db().rpc("ha_admin_coupon_active", { p_code: c.code, p_active: !c.active }); await reload(); }

  return <section className="ha-panel mb-6 p-5">
    <h2 className="text-[15px] font-bold">Kupon promo</h2>
    <p className="mt-1 text-[12px] leading-5 text-[var(--ha-muted)]">
      <b>Kode VIP</b> membuka VIP selama beberapa hari. Bagikan link-nya (tombol &quot;Salin link&quot;): kodenya terisi sendiri setelah orang mendaftar. Kode VIP sampai 7 hari hanya bisa dipakai sekali dalam 30 hari per email dan per perangkat.
      Hari gratis di atas 7 hari atau VVIP dihitung sebagai hadiah: sekali per email, tanpa cek perangkat. <b>Diskon</b> dipakai di kolom kupon saat memilih paket.
    </p>
    <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      <input value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))} placeholder="KODE, mis. ALPHA3" maxLength={24} className="ha-input font-mono"/>
      <select value={kind} onChange={e => { const k = e.target.value as "percent" | "free_days"; setKind(k); setValue(k === "percent" ? 20 : 3); setTier(k === "percent" ? "any" : "vip"); }} className="ha-input">
        <option value="free_days">Kode VIP (gratis hari)</option><option value="percent">Diskon %</option>
      </select>
      <label className="flex items-center gap-2 text-[12px] text-[var(--ha-faint)]">{kind === "percent" ? "Diskon %" : "Jumlah hari"}
        <input type="number" min={1} max={kind === "percent" ? 90 : 365} value={value} onChange={e => setValue(Number(e.target.value))} className="ha-input w-24"/></label>
      <select value={tier} onChange={e => setTier(e.target.value as "any" | "vip" | "vvip")} className="ha-input">
        {kind === "percent" && <option value="any">Semua paket</option>}
        <option value="vip">{kind === "percent" ? "Hanya paket VIP" : "Akses VIP"}</option>
        <option value="vvip">{kind === "percent" ? "Hanya paket VVIP" : "Akses VVIP"}</option>
      </select>
      <label className="flex items-center gap-2 text-[12px] text-[var(--ha-faint)]">Maks pemakaian
        <input type="number" min={1} value={maxUses} onChange={e => setMaxUses(Number(e.target.value))} className="ha-input w-24"/></label>
      <label className="flex items-center gap-2 text-[12px] text-[var(--ha-faint)]">Berlaku (hari, 0 = selamanya)
        <input type="number" min={0} value={days} onChange={e => setDays(Number(e.target.value))} className="ha-input w-20"/></label>
      <input value={note} onChange={e => setNote(e.target.value)} placeholder="Catatan, mis. Instagram Desember" className="ha-input"/>
      <button type="button" onClick={() => void save()} disabled={busy || code.length < 3} className="ha-btn-primary justify-center disabled:opacity-50">{busy ? <Loader2 size={14} className="animate-spin"/> : <Plus size={14}/>}Buat kupon</button>
    </div>
    {msg && <p role="status" className="mt-2 text-[12px] text-[var(--ha-cyan)]">{msg}</p>}
    {rows.length > 0 && <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[640px] text-left text-[13px]">
      <thead className="text-[11px] uppercase tracking-wider text-[var(--ha-faint)]"><tr>{["Kode", "Isi", "Dipakai", "Berlaku sampai", "Catatan", ""].map(h => <th key={h} className="py-2 pr-3">{h}</th>)}</tr></thead>
      <tbody>{rows.map(c => <tr key={c.code} className={"border-t border-[var(--ha-line)] " + (c.active ? "" : "opacity-50")}>
        <td className="py-2 pr-3"><span className="inline-flex items-center gap-1.5 font-mono font-semibold">{c.code}
          <button type="button" onClick={() => void navigator.clipboard.writeText(c.code)} aria-label="Salin" className="text-[var(--ha-faint)] hover:text-[var(--ha-cyan)]"><Copy size={12}/></button></span></td>
        <td className="py-2 pr-3">{label(c)}</td>
        <td className="py-2 pr-3 tabular-nums">{c.uses}/{c.max_uses}</td>
        <td className="py-2 pr-3 text-[var(--ha-muted)]">{c.expires_at ? new Date(c.expires_at).toLocaleDateString("id-ID") : "—"}</td>
        <td className="py-2 pr-3 text-[var(--ha-muted)]">{c.note ?? ""}</td>
        <td className="whitespace-nowrap py-2 text-right">{c.kind === "free_days" && <button type="button" onClick={() => void navigator.clipboard.writeText(`${window.location.origin}/signup?kode=${c.code}`).then(() => setMsg(`Link ${c.code} disalin.`))} className="mr-4 text-[12px] font-semibold text-[var(--ha-cyan)]">Salin link</button>}<button type="button" onClick={() => void toggle(c)} className="text-[12px] font-semibold text-[var(--ha-cyan)]">{c.active ? "Matikan" : "Aktifkan"}</button></td>
      </tr>)}</tbody>
    </table></div>}
  </section>;
}
