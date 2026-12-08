"use client";

import { useState } from "react";
import { Crown, Search } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export type MembershipRow = { user_id: string; display_name: string; plan: string; status: string; paid_until: string | null; vvip_until: string | null; membership: "vip" | "vvip" | "none" };
const date = (value: string) => new Date(value).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
export default function MembershipAdmin({ initial }: { initial: MembershipRow[] }) {
  const [rows, setRows] = useState(initial);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [days, setDays] = useState(30);
  const [confirm, setConfirm] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const member = rows.find(r => r.user_id === selected);
  const eligible = member && member.membership !== "none";
  async function load() {
    const { data, error } = await createClient().rpc("ha_membership_members", { p_query: query.trim() });
    if (error) throw error;
    setRows((data ?? []) as MembershipRow[]);
  }
  async function search() {
    setBusy(true); setError(""); setNotice(""); setSelected(null); setConfirm(null);
    try { await load(); } catch { setError("Daftar membership gagal dimuat."); } finally { setBusy(false); }
  }
  async function apply() {
    if (!member || confirm === null || busy || (confirm > 0 && !eligible)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { error } = await createClient().rpc("ha_membership_set_vvip", { p_target: member.user_id, p_days: confirm });
      if (error) throw error;
      setConfirm(null); setNotice("Membership berhasil diperbarui."); await load();
    } catch { setError("Perubahan gagal. Pastikan member masih memiliki akses aktif."); } finally { setBusy(false); }
  }
  return <section className="ha-panel mb-6 p-5">
    <div className="flex items-center gap-2"><Crown size={19} className="text-[var(--ha-warn)]"/><h2 className="text-[15px] font-bold">Membership VIP / VVIP</h2></div>
    <p className="mt-2 text-[12px] leading-5 text-[var(--ha-muted)]">VIP adalah akses standar (termasuk masa trial). VVIP membuka Public Chat. Berikan akses VVIP secara manual selama 30, 90, atau 365 hari. Akses hanya berlaku selama langganan/trial juga aktif. Tidak mengubah pembayaran atau tanggal akhir langganan.</p>
    <form className="mt-4 flex gap-2" onSubmit={e => { e.preventDefault(); void search(); }}>
      <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Cari nama atau ID member" aria-label="Cari member membership" className="min-w-0 flex-1 rounded-lg border border-[var(--ha-line)] bg-[var(--ha-bg)] px-3 py-2 text-[13px]"/>
      <button disabled={busy} className="ha-btn-ghost" type="submit"><Search size={16}/> Cari</button>
    </form>
    {error && <p role="alert" className="mt-3 text-[12px] text-[var(--ha-bear)]">{error}</p>}
    {notice && <p role="status" className="mt-3 text-[12px] text-[var(--ha-bull)]">{notice}</p>}
    <div className="mt-3 max-h-72 space-y-1 overflow-y-auto">{rows.length ? rows.map(r => <button key={r.user_id} type="button" disabled={busy} aria-pressed={selected === r.user_id} onClick={() => { setSelected(r.user_id); setConfirm(null); }} className={"flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left " + (selected === r.user_id ? "border-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)]" : "border-[var(--ha-line)]")}>
      <span className="min-w-0"><span className="block truncate text-[13px] font-semibold">{r.display_name}</span><span className="text-[11px] text-[var(--ha-muted)]">ID {r.user_id.slice(0,8)} · {r.plan}</span></span>
      <span className={"text-[12px] font-bold " + (r.membership === "vvip" ? "text-[var(--ha-warn)]" : "text-[var(--ha-muted)]")}>{r.membership === "none" ? "Tidak aktif" : r.membership.toUpperCase()}</span>
    </button>) : <p className="py-4 text-center text-[12px] text-[var(--ha-muted)]">Tidak ada member.</p>}</div>
    {member && <div className="mt-3 rounded-xl border border-[var(--ha-line)] bg-[var(--ha-bg)] p-3">
      <h3 className="text-[13px] font-semibold">{member.display_name} · ID {member.user_id.slice(0,8)}</h3>
      {member.vvip_until && <p className="mt-1 text-[12px] text-[var(--ha-muted)]">Grant VVIP sampai {date(member.vvip_until)}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select aria-label="Durasi VVIP" value={days} disabled={busy} onChange={e => { setDays(Number(e.target.value)); setConfirm(null); }} className="rounded-lg border border-[var(--ha-line)] bg-[var(--ha-panel-2)] px-2 py-2 text-[12px]">{[30,90,365].map(d => <option key={d} value={d}>{d} hari</option>)}</select>
        <button type="button" disabled={busy || !eligible} onClick={() => setConfirm(days)} className="ha-btn-primary">Aktifkan VVIP</button>
        {member.vvip_until && <button disabled={busy} type="button" onClick={() => setConfirm(0)} className="ha-btn-ghost text-[var(--ha-bear)]">Kembali ke VIP</button>}
      </div>
      {confirm !== null && <div className="mt-3 text-[12px]">Konfirmasi {confirm ? `VVIP selama ${confirm} hari` : "cabut VVIP"} untuk {member.display_name} (ID {member.user_id.slice(0,8)})?<div className="mt-2 flex gap-2"><button type="button" disabled={busy} onClick={() => setConfirm(null)} className="ha-btn-ghost">Batal</button><button type="button" disabled={busy} onClick={() => void apply()} className="ha-btn-primary">{busy ? "Memproses…" : "Konfirmasi"}</button></div></div>}
    </div>}
  </section>;
}
