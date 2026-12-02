"use client";

import { useState } from "react";
import { Copy, Loader2, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export type PromoRow = { code: string; kind: "monthly" | "yearly" | "lifetime"; max_uses: number; uses: number; expires_at: string | null; note: string | null; created_at: string };

const KIND_LABEL = { monthly: "Pro 1 bulan", yearly: "Pro 1 tahun", lifetime: "Permanen" } as const;
const field = "w-full rounded-lg border border-[var(--ha-line-strong)] bg-[var(--ha-bg)] px-3 py-2 text-[13px] outline-none focus:border-[var(--ha-cyan)]";

export default function PromoAdmin({ initial }: { initial: PromoRow[] }) {
  const [rows, setRows] = useState(initial);
  const [kind, setKind] = useState<PromoRow["kind"]>("monthly");
  const [count, setCount] = useState(1);
  const [maxUses, setMaxUses] = useState(1);
  const [expiresDays, setExpiresDays] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fresh, setFresh] = useState<string[]>([]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    const db = createClient();
    const { data, error } = await db.rpc("ha_create_promo_codes", {
      p_kind: kind, p_count: count, p_max_uses: maxUses,
      p_expires_days: expiresDays ? Number(expiresDays) : null, p_note: note || null,
    });
    if (error) { setBusy(false); setError(error.message); return; }
    setFresh((data as { code: string }[]).map(r => r.code));
    const list = await db.rpc("ha_list_promo_codes");
    setRows((list.data ?? []) as PromoRow[]);
    setBusy(false);
  }

  const copy = (text: string) => navigator.clipboard.writeText(text).catch(() => undefined);

  return <div className="space-y-5">
    <form onSubmit={create} className="ha-panel grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-5">
      <label className="text-[12px] font-semibold text-[var(--ha-muted)]">Jenis
        <select className={field + " mt-1"} value={kind} onChange={e => setKind(e.target.value as PromoRow["kind"])}>
          <option value="monthly">Pro 1 bulan</option><option value="yearly">Pro 1 tahun</option><option value="lifetime">Permanen</option>
        </select></label>
      <label className="text-[12px] font-semibold text-[var(--ha-muted)]">Jumlah kode
        <input className={field + " mt-1"} type="number" min={1} max={200} value={count} onChange={e => setCount(Number(e.target.value))}/></label>
      <label className="text-[12px] font-semibold text-[var(--ha-muted)]">Dipakai maks. per kode
        <input className={field + " mt-1"} type="number" min={1} max={10000} value={maxUses} onChange={e => setMaxUses(Number(e.target.value))}/></label>
      <label className="text-[12px] font-semibold text-[var(--ha-muted)]">Kedaluwarsa (hari, opsional)
        <input className={field + " mt-1"} type="number" min={1} placeholder="tanpa batas" value={expiresDays} onChange={e => setExpiresDays(e.target.value)}/></label>
      <label className="text-[12px] font-semibold text-[var(--ha-muted)]">Catatan
        <input className={field + " mt-1"} maxLength={200} placeholder="mis. giveaway IG" value={note} onChange={e => setNote(e.target.value)}/></label>
      <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-5">
        <button disabled={busy} className="ha-btn-primary">{busy ? <Loader2 size={15} className="animate-spin"/> : <Plus size={15}/>} Buat kode</button>
        {error && <span className="text-[12px] text-[var(--ha-bear)]">{error}</span>}
      </div>
    </form>

    {fresh.length > 0 && <div className="ha-panel border-[var(--ha-bull-line)] p-5">
      <div className="mb-2 flex items-center justify-between text-[13px] font-bold text-[var(--ha-bull)]">
        {fresh.length} kode baru
        <button onClick={() => copy(fresh.join("\n"))} className="ha-btn-ghost text-[12px]"><Copy size={13}/> Salin semua</button>
      </div>
      <pre className="whitespace-pre-wrap font-mono text-[14px] tracking-wider">{fresh.join("\n")}</pre>
    </div>}

    <div className="ha-panel overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-[13px]">
        <thead className="border-b border-[var(--ha-line)] text-[11px] uppercase tracking-wider text-[var(--ha-faint)]">
          <tr>{["Kode", "Jenis", "Dipakai", "Kedaluwarsa", "Catatan"].map(h => <th key={h} className="px-4 py-3">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={5} className="px-4 py-6 text-center text-[var(--ha-muted)]">Belum ada kode.</td></tr>}
          {rows.map(r => <tr key={r.code} className="border-b border-[var(--ha-line)] last:border-b-0">
            <td className="px-4 py-2.5 font-mono tracking-wider"><button onClick={() => copy(r.code)} className="hover:text-[var(--ha-cyan)]" title="Salin">{r.code}</button></td>
            <td className="px-4 py-2.5">{KIND_LABEL[r.kind]}</td>
            <td className={"px-4 py-2.5 tabular-nums " + (r.uses >= r.max_uses ? "text-[var(--ha-faint)]" : "")}>{r.uses}/{r.max_uses}</td>
            <td className="px-4 py-2.5 text-[var(--ha-muted)]">{r.expires_at ? new Date(r.expires_at).toLocaleDateString("id-ID") : "—"}</td>
            <td className="px-4 py-2.5 text-[var(--ha-muted)]">{r.note ?? ""}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
  </div>;
}
