"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Search, ShieldCheck, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export type CommunityStatus = { role: "analyst" | "moderator" | "member"; membership: "admin" | "vip" | "vvip" | "none"; can_read: boolean; can_post: boolean; can_moderate: boolean; muted_until: string | null; kicked_until: string | null };
type Member = { user_id: string; display_name: string; role: CommunityStatus["role"]; muted_until: string | null; kicked_until: string | null };
type Action = "mute" | "unmute" | "kick" | "restore" | "promote" | "demote";
const LABELS: Record<Action,string> = {mute:"Mute",unmute:"Unmute",kick:"Kick",restore:"Izinkan masuk",promote:"Jadikan Moderator",demote:"Cabut Moderator"};
const DURATIONS = [{value:10,label:"10 menit"},{value:60,label:"1 jam"},{value:1440,label:"24 jam"},{value:10080,label:"7 hari"}];
export const formatRestriction = (date: string) => new Date(date).toLocaleString("id-ID", { day:"numeric",month:"short",hour:"2-digit",minute:"2-digit" });

export default function CommunityModeration({ status, onClose, onChanged }: { status: CommunityStatus; onClose: () => void; onChanged: () => void }) {
  const [query,setQuery] = useState("");
  const [members,setMembers] = useState<Member[]>([]);
  const [selected,setSelected] = useState<string|null>(null);
  const [duration,setDuration] = useState(60);
  const [confirm,setConfirm] = useState<Action|null>(null);
  const [busy,setBusy] = useState(false);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const load = useCallback(async (q="") => {
    setLoading(true);setError("");
    try {
      const {data,error} = await createClient().rpc("ha_community_members",{p_query:q.trim()});
      if(error) {setError("Daftar member tidak dapat dimuat.");return;}
      setMembers((data ?? []) as Member[]);
    } catch {setError("Koneksi terputus.");}
    finally {setLoading(false);}
  },[]);
  useEffect(() => { const timer=window.setTimeout(()=>void load(),0);return ()=>window.clearTimeout(timer); },[load]);
  const member=members.find(m=>m.user_id===selected);
  const admin=status.role==="analyst";
  const canAct=member && member.role!=="analyst" && (admin || member.role==="member");
  async function apply(action:Action) {
    if(!member||!canAct||busy)return;
    setBusy(true);setError("");setNotice("");
    try {
      const {error}=await createClient().rpc("ha_community_moderate",{p_target:member.user_id,p_action:action,p_minutes:action==="mute"||action==="kick"?duration:null});
      if(error){setError("Aksi gagal. Periksa akses atau coba lagi.");return;}
      setNotice(LABELS[action]+" berhasil.");setConfirm(null);await load(query);onChanged();
    } catch {setError("Koneksi terputus.");}
    finally {setBusy(false);}
  }

  const actions: Action[] = member && canAct ? [
    member.muted_until?"unmute":"mute",member.kicked_until?"restore":"kick",
    ...(admin ? [member.role==="moderator"?"demote":"promote"] as Action[] : [])
  ] : [];
  return <section className="flex min-h-0 flex-1 flex-col border-b border-[var(--ha-line)] bg-[var(--ha-panel-2)]">
    <header className="flex shrink-0 items-center gap-2 border-b border-[var(--ha-line)] p-3"><ShieldCheck size={17} className="text-[var(--ha-cyan)]"/><h2 className="flex-1 text-[14px] font-semibold">Moderasi komunitas</h2><button type="button" onClick={onClose} aria-label="Tutup moderasi" className="rounded-lg p-2 text-[var(--ha-muted)]"><X size={16}/></button></header>
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
      <p className="mb-3 text-[12px] text-[var(--ha-muted)]">Mute hanya membatasi pengiriman pesan. Kick menutup akses Public Chat sementara, bukan akun Hidden Alpha. Analyst dapat mengatur role Moderator.</p>
      <form onSubmit={e=>{e.preventDefault();setSelected(null);setConfirm(null);void load(query);}} className="mb-3 flex gap-2"><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Cari nama atau ID member" aria-label="Cari member" className="min-w-0 flex-1 rounded-lg border border-[var(--ha-line)] bg-[var(--ha-bg)] px-3 py-2 text-[13px]"/><button type="submit" disabled={loading||busy} aria-label="Cari" className="rounded-lg border border-[var(--ha-line)] px-3 text-[var(--ha-cyan)]"><Search size={16}/></button></form>
      {error && <p role="alert" className="mb-2 text-[12px] text-[var(--ha-bear)]">{error}</p>}
      {notice && <p role="status" className="mb-2 text-[12px] text-[var(--ha-bull)]">{notice}</p>}
      {loading ? <div className="grid place-items-center py-6"><Loader2 size={20} className="animate-spin"/></div> : !members.length ? <p className="py-6 text-center text-[13px] text-[var(--ha-muted)]">Belum ada member yang cocok.</p> : <div className="space-y-1">
        {members.map(m=><button key={m.user_id} type="button" disabled={busy} onClick={()=>{setSelected(m.user_id);setConfirm(null);}} aria-pressed={selected===m.user_id} className={"flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left "+(selected===m.user_id?"border-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)]":"border-[var(--ha-line)]")}>
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[var(--ha-raised)] font-semibold">{m.display_name.slice(0,1).toUpperCase()}</span><span className="min-w-0 flex-1"><span className="block truncate text-[13px] font-semibold">{m.display_name}</span><span className="block text-[11px] text-[var(--ha-muted)]">{m.role==="analyst"?"Analyst":m.role==="moderator"?"Moderator":"Member"} · ID {m.user_id.slice(0,8)}</span></span>
          {m.kicked_until ? <span className="text-[11px] text-[var(--ha-bear)]">Kicked</span> : m.muted_until ? <span className="text-[11px] text-[var(--ha-warn)]">Muted</span> : null}
        </button>)}
      </div>}
      {member && <div className="mt-3 rounded-xl border border-[var(--ha-line-strong)] bg-[var(--ha-bg)] p-3"><h3 className="text-[13px] font-semibold">{member.display_name} <span className="font-normal text-[var(--ha-muted)]">· ID {member.user_id.slice(0,8)}</span></h3>
        {member.muted_until && <p className="text-[11px] text-[var(--ha-warn)]">Mute sampai {formatRestriction(member.muted_until)}</p>}{member.kicked_until && <p className="text-[11px] text-[var(--ha-bear)]">Kick sampai {formatRestriction(member.kicked_until)}</p>}
        {canAct ? <><label className="mt-3 flex items-center justify-between gap-2 text-[12px] text-[var(--ha-muted)]">Durasi mute/kick<select value={duration} onChange={e=>{setDuration(Number(e.target.value));setConfirm(null);}} disabled={busy} className="rounded-lg border border-[var(--ha-line)] bg-[var(--ha-panel-2)] px-2 py-1">{DURATIONS.map(d=><option key={d.value} value={d.value}>{d.label}</option>)}</select></label>
          <div className="mt-3 flex flex-wrap gap-2">{actions.map(a=><button key={a} disabled={busy} type="button" onClick={()=>setConfirm(a)} className={"rounded-lg border border-[var(--ha-line-strong)] px-3 py-2 text-[12px] font-semibold "+(a==="kick"||a==="mute"||a==="demote"?"text-[var(--ha-bear)]":"text-[var(--ha-cyan)]")}>{LABELS[a]}</button>)}</div>
          {confirm && <div className="mt-3 rounded-lg border border-[var(--ha-line)] p-2 text-[12px]">Konfirmasi {LABELS[confirm]} untuk {member.display_name} (ID {member.user_id.slice(0,8)})?<div className="mt-2 flex gap-2"><button disabled={busy} type="button" onClick={()=>setConfirm(null)} className="rounded-lg border border-[var(--ha-line)] px-3 py-2">Batal</button><button disabled={busy} type="button" onClick={()=>void apply(confirm)} className="rounded-lg bg-[var(--ha-cyan)] px-3 py-2 font-semibold text-[#03121c]">{busy?"Memproses…":"Konfirmasi"}</button></div></div>}
        </> : <p className="mt-2 text-[12px] text-[var(--ha-muted)]">Akun ini dilindungi dari moderasi role kamu.</p>}
      </div>}
    </div>
  </section>;
}
