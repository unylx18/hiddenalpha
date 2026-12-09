"use client";

import { useState } from "react";
import { CheckCircle2, ExternalLink, Loader2, XCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { MODULES } from "@/lib/academy/modules";

export type AcademySubmission = { id: string; user_id: string; email: string; module: number; body: string; file_path: string | null;
  status: "pending" | "approved" | "rejected"; feedback: string | null; updated_at: string; passed_modules: number; certificate: string | null; reward_at: string | null };

const RESULT: Record<string, string> = {
  approved: "Disetujui.", rejected: "Dikembalikan untuk revisi.", approved_rewarded: "Disetujui, hadiah Academy sudah ditambahkan ke membership.",
  approved_no_certificate: "Disetujui. Hadiah belum cair karena member belum klaim sertifikat (belum lulus 12 kuis).", not_found: "Tugas tidak ditemukan.",
};

/** Admin: review Academy practical tasks and set the graduation reward. */
export default function AcademyAdmin({ initial, rewardDays, rewardTier }: { initial: AcademySubmission[]; rewardDays: number; rewardTier: "vip" | "vvip" }) {
  const [rows, setRows] = useState(initial);
  const [filter, setFilter] = useState<"pending" | "all">("pending");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null), [msg, setMsg] = useState("");
  const [days, setDays] = useState(rewardDays), [tier, setTier] = useState(rewardTier);
  const db = () => createClient();
  const reload = async () => { const { data } = await db().rpc("ha_admin_academy_submissions", { p_status: null }); if (data) setRows(data as AcademySubmission[]); };

  async function review(r: AcademySubmission, approve: boolean) {
    setBusy(r.id); setMsg("");
    const { data, error } = await db().rpc("ha_admin_review_submission", { p_id: r.id, p_approve: approve, p_feedback: notes[r.id] ?? "" });
    setBusy(null);
    setMsg(error ? error.message : `${r.email} · modul ${r.module}: ${RESULT[data as string] ?? data}`);
    await reload();
  }
  async function openFile(path: string) {
    const { data } = await db().storage.from("academy-submissions").createSignedUrl(path, 600);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
  }
  async function saveReward() {
    setBusy("reward"); setMsg("");
    const { error } = await db().rpc("ha_admin_academy_settings", { p_reward_days: days, p_reward_tier: tier });
    setBusy(null); setMsg(error ? error.message : `Hadiah lulus: ${days} hari ${tier.toUpperCase()}.`);
  }

  const shown = rows.filter(r => filter === "all" || r.status === "pending");
  const pending = rows.filter(r => r.status === "pending").length;
  return <section className="ha-panel mb-6 p-5">
    <div className="flex flex-wrap items-center gap-3">
      <h2 className="text-[15px] font-bold">Academy: tugas praktik {pending > 0 && <span className="ml-1 rounded-full bg-[var(--ha-warn)] px-2 py-0.5 text-[11px] text-[#03121c]">{pending} menunggu</span>}</h2>
      <div className="ha-seg ml-auto">{(["pending", "all"] as const).map(f => <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === "pending" ? "Menunggu" : "Semua"}</button>)}</div>
    </div>
    <p className="mt-1 text-[12px] leading-5 text-[var(--ha-muted)]">Setujui tugas yang menunjukkan proses (level, alasan, invalidation, evaluasi), bukan yang profit. Menyetujui tugas <b>modul 12</b> dari member yang sudah klaim sertifikat otomatis menambah hadiah sekali.</p>

    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-[var(--ha-raised)] p-3 text-[12px]">
      <span>Hadiah lulus:</span>
      <input type="number" min={0} max={365} value={days} onChange={e => setDays(Math.max(0, Math.min(365, Number(e.target.value) || 0)))} className="ha-input w-20"/>
      <span>hari</span>
      <div className="ha-seg">{(["vip", "vvip"] as const).map(x => <button key={x} type="button" aria-pressed={tier === x} onClick={() => setTier(x)}>{x.toUpperCase()}</button>)}</div>
      <button type="button" onClick={() => void saveReward()} disabled={busy === "reward"} className="ha-btn-ghost">Simpan</button>
      <span className="text-[var(--ha-faint)]">0 = tanpa hadiah. Hadiah USDT tidak otomatis; kirim manual bila mau.</span>
    </div>
    {msg && <p className="mt-3 text-[12px] text-[var(--ha-cyan)]">{msg}</p>}

    <div className="mt-4 space-y-3">
      {!shown.length && <p className="text-[13px] text-[var(--ha-muted)]">Tidak ada tugas {filter === "pending" ? "yang menunggu" : ""}.</p>}
      {shown.map(r => <article key={r.id} className="rounded-xl border border-[var(--ha-line)] p-4">
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <b className="text-[13px]">{r.email}</b>
          <span className="rounded-full bg-[var(--ha-cyan-soft)] px-2 py-0.5 text-[var(--ha-cyan)]">Modul {r.module} · {MODULES[r.module - 1]?.title}</span>
          <span className="text-[var(--ha-faint)]">{r.passed_modules}/12 kuis lulus{r.certificate ? ` · ${r.certificate}` : ""}{r.reward_at ? " · hadiah sudah cair" : ""}</span>
          <span className={"ml-auto font-semibold " + (r.status === "approved" ? "text-[var(--ha-bull)]" : r.status === "rejected" ? "text-[var(--ha-bear)]" : "text-[var(--ha-warn)]")}>{r.status}</span>
        </div>
        <p className="mt-2 whitespace-pre-wrap text-[13px] leading-6">{r.body}</p>
        {r.file_path && <button type="button" onClick={() => void openFile(r.file_path!)} className="mt-2 inline-flex items-center gap-1 text-[12px] text-[var(--ha-cyan)] hover:underline"><ExternalLink size={12}/>Lihat lampiran</button>}
        {r.status === "pending" && <div className="mt-3 flex flex-wrap gap-2">
          <input value={notes[r.id] ?? ""} onChange={e => setNotes(n => ({ ...n, [r.id]: e.target.value }))} placeholder="Catatan untuk member (opsional)" className="ha-input min-w-[220px] flex-1"/>
          <button type="button" disabled={busy === r.id} onClick={() => void review(r, false)} className="ha-btn-ghost text-[var(--ha-bear)]"><XCircle size={14}/>Revisi</button>
          <button type="button" disabled={busy === r.id} onClick={() => void review(r, true)} className="ha-btn-primary">{busy === r.id ? <Loader2 size={14} className="animate-spin"/> : <CheckCircle2 size={14}/>}Setujui</button>
        </div>}
        {r.status !== "pending" && r.feedback && <p className="mt-2 text-[12px] text-[var(--ha-muted)]">Catatan: {r.feedback}</p>}
      </article>)}
    </div>
  </section>;
}
