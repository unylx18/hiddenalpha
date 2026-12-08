"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LockKeyhole, Loader2, MessageCircle, RefreshCw, Send, ShieldCheck, Trash2, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import CommunityModeration, { type CommunityStatus, formatRestriction } from "./community-moderation";

type Message = { id: string; author_id: string; author_name: string; author_is_analyst: boolean; author_is_moderator: boolean; body: string; created_at: string };
const FIELDS = "id,author_id,author_name,author_is_analyst,author_is_moderator,body,created_at";
const time = (iso: string) => new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
const date = (iso: string) => new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "long" });

export default function CommunityChat({ userId }: { userId: string; isAdmin: boolean }) {
  const [status, setStatus] = useState<CommunityStatus|null>(null);
  const [manage, setManage] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const alive = useRef(false);
  const seq = useRef(0);
  const sending = useRef(false);

  const reload = useCallback(async () => {
    const request = ++seq.current;
    try {
      const db=createClient();
      const access=await db.rpc("ha_community_status");
      if (!alive.current || request !== seq.current) return;
      if(access.error || !access.data) {setStatus(null);setMessages([]);setLoadError("Akses Public Chat belum dapat diperiksa.");return;}
      const next=access.data as CommunityStatus;setStatus(next);
      if(!next.can_read){setMessages([]);setLoadError("");return;}
      const { data, error } = await db.from("ha_community_messages").select(FIELDS)
        .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(100);
      if (!alive.current || request !== seq.current) return;
      if (error) { setLoadError("Public Chat belum dapat dimuat. Coba lagi."); return; }
      setMessages((data as Message[]).reverse());
      setLoadError("");
    } catch {
      if (alive.current && request === seq.current) setLoadError("Koneksi terputus. Coba lagi.");
    } finally {
      if (alive.current && request === seq.current) { setLoading(false); setRefreshing(false); }
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    const db = createClient();
    const ch = db.channel("ha-community-chat")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "ha_community_messages" }, () => void reload())
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "ha_community_messages" }, () => void reload())
      .subscribe(status => { if (status === "SUBSCRIBED") void reload(); });
    const initial = window.setTimeout(() => void reload(), 0);
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void reload(); }, 15_000);
    return () => { alive.current = false; ++seq.current; window.clearTimeout(initial); window.clearInterval(timer); void db.removeChannel(ch); };
  }, [reload]);

  useEffect(() => { if (stick.current && list.current) list.current.scrollTop = list.current.scrollHeight; }, [messages]);

  async function send() {
    const body = draft.trim();
    if (!body || sending.current || loading || loadError || !status?.can_post) return;
    sending.current = true;
    setBusy(true); setError("");
    try {
      const { error } = await createClient().from("ha_community_messages").insert({ body });
      if (error) { setError(error.code === "P0001" ? "Terlalu cepat mengirim pesan. Tunggu sebentar." : "Pesan belum terkirim. Akses mungkin dibatasi."); await reload(); return; }
      setDraft(""); stick.current = true; await reload();
    } catch { setError("Koneksi terputus. Pesan masih ada di kolom pesan."); }
    finally { sending.current = false; setBusy(false); }
  }

  async function remove(id: string) {
    if (!status?.can_moderate || removing) return;
    setRemoving(id); setError("");
    try {
      const { data, error } = await createClient().from("ha_community_messages").delete().eq("id", id).select("id");
      if (error || !data?.length) { setError("Pesan belum dapat dihapus atau akses sudah berubah."); await reload(); return; }
      setConfirm(null); await reload();
    } catch { setError("Pesan belum dapat dihapus."); }
    finally { setRemoving(null); }
  }

  const canManage=status?.can_moderate===true;
  const canPost=status?.can_post===true;
  return <section className="flex h-full min-h-0 flex-col">
    <header className="flex shrink-0 items-center gap-3 border-b border-[var(--ha-line)] px-4 py-3">
      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--ha-cyan-soft)] text-[var(--ha-cyan)]"><Users size={22}/></div>
      <div className="min-w-0 flex-1"><h1 className="text-[16px] font-semibold">Public Chat <span className="ml-1 text-[10px] font-bold tracking-wide text-[var(--ha-warn)]">VVIP</span></h1><p className="text-[12px] text-[var(--ha-muted)]">Diskusi market bersama member Hidden Alpha.</p></div>
      {canManage && <button type="button" onClick={()=>setManage(v=>!v)} aria-pressed={manage} className="inline-flex items-center gap-1 rounded-lg border border-[var(--ha-line)] p-2 text-[12px] font-semibold text-[var(--ha-cyan)]"><ShieldCheck size={15}/>Moderasi</button>}
      <button type="button" aria-label="Muat ulang chat" disabled={refreshing} onClick={() => { setRefreshing(true); void reload(); }} className="rounded-lg border border-[var(--ha-line)] p-2 text-[var(--ha-muted)]"><RefreshCw size={15} className={refreshing ? "animate-spin" : ""}/></button>
    </header>
    <div className="shrink-0 border-b border-[var(--ha-line)] px-4 py-2 text-[11px] leading-5 text-[var(--ha-muted)]">Pesan dapat dibaca member lain. Jaga privasi, hindari spam, dan jangan bagikan kredensial atau data pribadi. Diskusi bukan saran keuangan.</div>
    {manage && canManage && status ? <CommunityModeration status={status} onClose={()=>setManage(false)} onChanged={()=>void reload()}/> : <>
    {status && (status.membership === "vip" || status.membership === "none") ? <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center"><LockKeyhole size={28} className="text-[var(--ha-warn)]"/><h2 className="text-[18px] font-bold">Khusus member VVIP</h2><p className="max-w-sm text-[13px] leading-6 text-[var(--ha-muted)]">Public Chat adalah komunitas eksklusif VVIP. Private Analyst dan fitur trading tetap dapat digunakan sesuai membership kamu.</p><Link href="/billing" className="ha-btn-ghost">Lihat membership</Link></div> : <>
    {status?.kicked_until && <p role="alert" className="px-4 py-3 text-[13px] text-[var(--ha-bear)]">Akses Public Chat dibatasi sampai {formatRestriction(status.kicked_until)}.</p>}
    {!status?.kicked_until && status?.muted_until && <p role="alert" className="px-4 py-3 text-[13px] text-[var(--ha-warn)]">Kamu di-mute sampai {formatRestriction(status.muted_until)}. Kamu masih dapat membaca chat.</p>}
    <div ref={list} onScroll={() => { if (list.current) stick.current = list.current.scrollHeight - list.current.scrollTop - list.current.clientHeight < 100; }} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4" aria-label="Pesan public chat" role="log">
      {loading ? <div className="grid h-full place-items-center text-[var(--ha-muted)]"><Loader2 size={22} className="animate-spin"/></div> : null}
      {loadError && <p role="alert" className="rounded-xl border border-[var(--ha-line)] p-3 text-center text-[13px] text-[var(--ha-warn)]">{loadError}</p>}
      {!loading && !loadError && status?.can_read && !messages.length && <div className="flex h-full min-h-[150px] flex-col items-center justify-center gap-2 text-center">
        <MessageCircle size={30} className="text-[var(--ha-cyan)]"/><h2 className="font-semibold">Mulai diskusi pertama</h2><p className="max-w-xs text-[13px] text-[var(--ha-muted)]">Bagikan pandangan market atau tanya member lain tentang setup trading.</p>
      </div>}
      {messages.map((m, i) => {
        const own = m.author_id === userId;
        return <div key={m.id}>
          {(i === 0 || date(m.created_at) !== date(messages[i-1].created_at)) && <div className="mb-3 text-center text-[11px] text-[var(--ha-faint)]">{date(m.created_at)}</div>}
          <div className={"flex items-start gap-2 " + (own ? "justify-end" : "")}>
            {!own && <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[var(--ha-line)] bg-[var(--ha-raised)] text-[13px] font-bold uppercase">{m.author_name.slice(0,1)}</span>}
            <div className={"min-w-0 max-w-[85%] rounded-xl border px-3 py-2 " + (own ? "border-[var(--ha-cyan)]/30 bg-[var(--ha-cyan-soft)]" : "border-[var(--ha-line)] bg-[var(--ha-panel-2)]")}>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]"><span className="break-all font-semibold text-[var(--ha-cyan)]">{own ? "Kamu" : m.author_name}</span>{m.author_is_analyst ? <span className="inline-flex items-center gap-1 font-semibold text-[var(--ha-bull)]"><ShieldCheck size={12}/>Analyst</span> : m.author_is_moderator ? <span className="inline-flex items-center gap-1 font-semibold text-[var(--ha-cyan)]"><ShieldCheck size={12}/>Moderator</span> : null}<span className="text-[var(--ha-faint)]">{time(m.created_at)}</span></div>
              <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere] text-[14px] leading-6">{m.body}</p>
              {canManage && (status?.role==="analyst" || (!m.author_is_analyst && !m.author_is_moderator)) && <div className="mt-1 flex justify-end">{confirm === m.id ? <div className="flex items-center gap-2 text-[11px]"><span>Hapus pesan?</span><button type="button" onClick={() => setConfirm(null)} className="text-[var(--ha-muted)]">Batal</button><button type="button" disabled={removing !== null} onClick={() => void remove(m.id)} className="font-semibold text-[var(--ha-bear)]">Hapus</button></div> : <button type="button" onClick={() => setConfirm(m.id)} aria-label="Moderasi pesan" className="p-1 text-[var(--ha-faint)] hover:text-[var(--ha-bear)]"><Trash2 size={13}/></button>}</div>}
            </div>
          </div>
        </div>;
      })}
    </div>
    <form onSubmit={e => { e.preventDefault(); void send(); }} className="shrink-0 border-t border-[var(--ha-line)] bg-[var(--ha-bg)] px-4 py-3">
      {error && <p role="alert" className="mb-2 text-[12px] text-[var(--ha-bear)]">{error}</p>}
      <div className="flex items-end gap-2"><textarea rows={1} maxLength={2000} value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} disabled={busy || loading || !!loadError || !canPost} placeholder="Tulis pesan public…" aria-label="Pesan public" className="min-h-11 max-h-32 min-w-0 flex-1 resize-none rounded-xl border border-[var(--ha-line-strong)] bg-[var(--ha-panel-2)] px-3 py-2.5 text-[14px] outline-none [field-sizing:content] focus:border-[var(--ha-cyan)]"/>
        <button type="submit" disabled={busy || loading || !!loadError || !canPost || !draft.trim()} aria-label="Kirim pesan public" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--ha-cyan)] text-[#03121c] disabled:opacity-40">{busy ? <Loader2 size={17} className="animate-spin"/> : <Send size={17}/>}</button></div>
    </form>
    </>}
    </>}
  </section>;
}
