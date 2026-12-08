"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, CheckCheck, Loader2, MessageCircle, Send, ShieldCheck, Sparkles, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAccount } from "@/components/account/account-context";
import { Mark } from "./brand";
import CommunityChat from "./community-chat";

type Msg = { id: string; user_id: string; sender: "user" | "analyst"; body: string; created_at: string; read_at: string | null };
type Thread = { user_id: string; email: string; display_name: string | null; last_body: string; last_sender: string; last_at: string; unread: number };

const QUICK = [
  "Bisa review rencana entry saya?",
  "Bagaimana pandangan market minggu ini?",
  "Bantu saya atur risk management",
  "Koin apa yang menarik untuk dipantau?",
];

const time = (iso: string) => new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
const dayLabel = (iso: string) => {
  const d = new Date(iso), today = new Date();
  const y = new Date(today); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Hari ini";
  if (d.toDateString() === y.toDateString()) return "Kemarin";
  return d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long" });
};

/** Messages of one thread with live updates. */
function useThread(userId: string | null) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    const db = createClient();
    const t = window.setTimeout(() => setLoading(true), 0);
    db.from("ha_chat_messages").select("id,user_id,sender,body,created_at,read_at").eq("user_id", userId)
      .order("created_at", { ascending: true }).limit(500)
      .then(({ data }) => { if (alive) { setMsgs((data ?? []) as Msg[]); setLoading(false); } });
    const ch = db.channel(`chat:${userId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "ha_chat_messages", filter: `user_id=eq.${userId}` },
        p => setMsgs(prev => prev.some(m => m.id === (p.new as Msg).id) ? prev : [...prev, p.new as Msg]))
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "ha_chat_messages", filter: `user_id=eq.${userId}` },
        p => setMsgs(prev => prev.map(m => m.id === (p.new as Msg).id ? (p.new as Msg) : m)))
      .subscribe();
    return () => { alive = false; window.clearTimeout(t); void db.removeChannel(ch); };
  }, [userId]);
  return { msgs, setMsgs, loading };
}

function Bubbles({ msgs, mine, loading, empty }: { msgs: Msg[]; mine: "user" | "analyst"; loading: boolean; empty: React.ReactNode }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);
  if (loading) return <div className="grid flex-1 place-items-center text-[var(--ha-faint)]"><Loader2 className="animate-spin" size={20}/></div>;
  if (!msgs.length) return <div className="flex-1 overflow-y-auto">{empty}</div>;
  return <div className="flex-1 space-y-1.5 overflow-y-auto px-4 py-5 lg:px-6">
    {msgs.map((m, i) => {
      const own = m.sender === mine, day = dayLabel(m.created_at), showDay = i === 0 || day !== dayLabel(msgs[i - 1].created_at);
      return <div key={m.id}>
        {showDay && <div className="my-4 text-center"><span className="rounded-full border border-[var(--ha-line)] bg-[var(--ha-panel-2)] px-3 py-1 text-[11px] text-[var(--ha-faint)]">{day}</span></div>}
        <div className={"flex " + (own ? "justify-end" : "justify-start")}>
          <div className={"max-w-[82%] rounded-2xl px-4 py-2.5 text-[14px] leading-6 shadow-sm lg:max-w-[70%] " +
            (own ? "rounded-br-md bg-[linear-gradient(135deg,#22c8f5,#1aa3d6)] text-[#03121c]" : "rounded-bl-md border border-[var(--ha-line)] bg-[var(--ha-panel-2)] text-[var(--ha-ink)]")}>
            <p className="whitespace-pre-wrap break-words">{m.body}</p>
            <div className={"mt-0.5 flex items-center justify-end gap-1 text-[10px] " + (own ? "text-[#03121c]/70" : "text-[var(--ha-faint)]")}>
              {time(m.created_at)}{own && <CheckCheck size={12} className={m.read_at ? "" : "opacity-50"}/>}
            </div>
          </div>
        </div>
      </div>;
    })}
    <div ref={end}/>
  </div>;
}

function Composer({ onSend, disabled, quick }: { onSend: (text: string) => Promise<boolean>; disabled?: boolean; quick?: boolean }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  async function submit(value = text) {
    const v = value.trim();
    if (!v || busy) return;
    setBusy(true);
    const ok = await onSend(v);
    setBusy(false);
    if (ok) { setText(""); area.current?.focus(); }
  }
  return <div className="border-t border-[var(--ha-line)] bg-[rgba(3,9,15,.7)] px-4 py-3 backdrop-blur lg:px-6">
    {quick && <div className="mb-2.5 flex gap-2 overflow-x-auto pb-1">
      {QUICK.map(q => <button key={q} type="button" onClick={() => void submit(q)} disabled={busy || disabled}
        className="shrink-0 rounded-full border border-[var(--ha-line-strong)] px-3 py-1.5 text-[12px] text-[var(--ha-muted)] transition hover:border-[var(--ha-cyan)] hover:text-[var(--ha-ink)]">{q}</button>)}
    </div>}
    <div className="flex items-end gap-2">
      <textarea ref={area} value={text} onChange={e => setText(e.target.value.slice(0, 4000))} rows={1} disabled={disabled}
        onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void submit(); } }}
        placeholder="Tulis pesan… (Enter untuk kirim, Shift+Enter baris baru)" aria-label="Pesan"
        className="max-h-40 min-h-[44px] flex-1 resize-none rounded-xl border border-[var(--ha-line-strong)] bg-[var(--ha-bg)] px-4 py-2.5 text-[14px] text-[var(--ha-ink)] outline-none [field-sizing:content] placeholder:text-[var(--ha-faint)] focus:border-[var(--ha-cyan)]"/>
      <button type="button" onClick={() => void submit()} disabled={busy || disabled || !text.trim()} aria-label="Kirim"
        className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[var(--ha-cyan)] text-[#03121c] transition hover:brightness-110 disabled:opacity-40">
        {busy ? <Loader2 size={17} className="animate-spin"/> : <Send size={17}/>}
      </button>
    </div>
  </div>;
}

/** Customer side: one private thread with the analyst. */
function CustomerChat({ userId }: { userId: string }) {
  const { msgs, setMsgs, loading } = useThread(userId);
  const [error, setError] = useState("");
  useEffect(() => { if (msgs.some(m => m.sender === "analyst" && !m.read_at)) void createClient().rpc("ha_chat_mark_read", {}); }, [msgs]);
  const send = useCallback(async (body: string) => {
    setError("");
    const { data, error: e } = await createClient().from("ha_chat_messages").insert({ user_id: userId, sender: "user", body }).select().single();
    if (e) { setError("Pesan belum terkirim. Coba lagi."); return false; }
    setMsgs(prev => prev.some(m => m.id === data.id) ? prev : [...prev, data as Msg]);
    return true;
  }, [userId, setMsgs]);
  return <div className="flex h-full min-h-0 flex-col">
    <header className="flex items-center gap-3 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] px-4 py-3 backdrop-blur-xl lg:px-6">
      <div className="relative grid h-11 w-11 place-items-center rounded-full border border-[var(--ha-line-strong)] bg-[var(--ha-panel-2)]">
        <Mark size={26}/>
        <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[var(--ha-bg)] bg-[var(--ha-bull)]"/>
      </div>
      <div className="min-w-0">
        <h1 className="flex items-center gap-1.5 text-[16px] font-semibold">Private Analyst <ShieldCheck size={15} className="text-[var(--ha-cyan)]"/></h1>
        <p className="truncate text-[12px] text-[var(--ha-faint)]">Konsultasi langsung dengan Richie, analyst Hidden Alpha · biasanya dibalas dalam beberapa jam</p>
      </div>
    </header>
    <Bubbles msgs={msgs} mine="user" loading={loading} empty={
      <div className="mx-auto flex max-w-md flex-col items-center px-6 py-14 text-center">
        <div className="grid h-16 w-16 place-items-center rounded-2xl bg-[var(--ha-cyan-soft)] text-[var(--ha-cyan)]"><MessageCircle size={30}/></div>
        <h2 className="mt-4 text-[20px] font-semibold">Ngobrol langsung dengan analyst</h2>
        <p className="mt-2 text-[14px] leading-6 text-[var(--ha-muted)]">Tanya soal setup yang sedang kamu lihat, minta pendapat soal market, atau bahas rencana trading dan manajemen risikomu. Percakapan ini privat, hanya kamu dan analyst yang bisa membacanya.</p>
        <div className="mt-5 grid w-full gap-2 text-left text-[13px] text-[var(--ha-muted)]">
          {["Kirim pair, timeframe dan rencana entry-mu supaya bisa dibahas detail", "Balasan juga masuk ke Telegram kalau sudah terhubung", "Analisis bersifat edukasi, bukan perintah beli atau jual"].map(t =>
            <div key={t} className="flex items-start gap-2"><Sparkles size={14} className="mt-1 shrink-0 text-[var(--ha-cyan)]"/>{t}</div>)}
        </div>
      </div>}/>
    {error && <p className="px-6 pb-1 text-[12px] text-[var(--ha-bear)]">{error}</p>}
    <Composer onSend={send} quick={!msgs.length}/>
  </div>;
}

/** Analyst side: inbox of all customer threads plus the open thread. */
function AnalystInbox() {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data } = await createClient().rpc("ha_chat_inbox");
    setThreads((data ?? []) as Thread[]);
  }, []);
  useEffect(() => {
    const t = window.setTimeout(() => {
      void load();
      const u = new URLSearchParams(window.location.search).get("u");
      if (u && /^[0-9a-f-]{36}$/.test(u)) setActive(u);
    }, 0);
    const db = createClient();
    const ch = db.channel("chat:inbox").on("postgres_changes", { event: "INSERT", schema: "public", table: "ha_chat_messages" }, () => void load()).subscribe();
    return () => { window.clearTimeout(t); void db.removeChannel(ch); };
  }, [load]);
  const { msgs, setMsgs, loading } = useThread(active);
  useEffect(() => {
    if (active && msgs.some(m => m.sender === "user" && !m.read_at)) void createClient().rpc("ha_chat_mark_read", { p_user: active }).then(() => load());
  }, [active, msgs, load]);
  const current = useMemo(() => threads.find(t => t.user_id === active), [threads, active]);
  const send = useCallback(async (body: string) => {
    if (!active) return false;
    const { data, error } = await createClient().from("ha_chat_messages").insert({ user_id: active, sender: "analyst", body }).select().single();
    if (error) return false;
    setMsgs(prev => prev.some(m => m.id === data.id) ? prev : [...prev, data as Msg]);
    void load();
    return true;
  }, [active, setMsgs, load]);
  const unread = threads.reduce((a, t) => a + Number(t.unread), 0);

  return <div className="flex h-full min-h-0">
    <aside className={"w-full shrink-0 flex-col border-r border-[var(--ha-line)] bg-[var(--ha-panel-2)] md:flex md:w-[320px] " + (active ? "hidden" : "flex")}>
      <div className="border-b border-[var(--ha-line)] px-4 py-4">
        <h1 className="text-[16px] font-semibold">Inbox Private Analyst</h1>
        <p className="text-[12px] text-[var(--ha-faint)]">{threads.length} percakapan{unread ? ` · ${unread} belum dibaca` : ""}</p>
      </div>
      <div className="flex-1 overflow-y-auto">
        {!threads.length && <p className="px-4 py-10 text-center text-[13px] text-[var(--ha-muted)]">Belum ada pesan dari pelanggan.</p>}
        {threads.map(t => <button key={t.user_id} type="button" onClick={() => setActive(t.user_id)}
          className={"flex w-full items-start gap-3 border-b border-[var(--ha-line)] px-4 py-3 text-left transition " + (active === t.user_id ? "bg-[var(--ha-cyan-soft)]" : "hover:bg-[var(--ha-raised)]")}>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--ha-raised)] text-[14px] font-semibold uppercase">{(t.display_name || t.email || "?").slice(0, 1)}</span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2"><span className="truncate text-[13px] font-semibold">{t.display_name || t.email}</span>
              <span className="ml-auto shrink-0 text-[10px] text-[var(--ha-faint)]">{time(t.last_at)}</span></span>
            <span className="mt-0.5 flex items-center gap-2"><span className="truncate text-[12px] text-[var(--ha-muted)]">{t.last_sender === "analyst" ? "Kamu: " : ""}{t.last_body}</span>
              {Number(t.unread) > 0 && <span className="ml-auto grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-[var(--ha-cyan)] px-1.5 text-[10px] font-bold text-[#03121c]">{t.unread}</span>}</span>
          </span>
        </button>)}
      </div>
    </aside>
    <section className={"min-w-0 flex-1 flex-col " + (active ? "flex" : "hidden md:flex")}>
      {active ? <>
        <header className="flex items-center gap-3 border-b border-[var(--ha-line)] px-4 py-3 lg:px-6">
          <button type="button" onClick={() => setActive(null)} className="rounded-lg border border-[var(--ha-line)] p-1.5 md:hidden" aria-label="Kembali"><ArrowLeft size={16}/></button>
          <div className="min-w-0"><div className="truncate text-[15px] font-semibold">{current?.display_name || current?.email || "Pelanggan"}</div>
            <div className="truncate text-[12px] text-[var(--ha-faint)]">{current?.email}</div></div>
        </header>
        <Bubbles msgs={msgs} mine="analyst" loading={loading} empty={<p className="px-6 py-10 text-center text-[13px] text-[var(--ha-muted)]">Belum ada pesan.</p>}/>
        <Composer onSend={send}/>
      </> : <div className="grid flex-1 place-items-center text-[13px] text-[var(--ha-muted)]">Pilih percakapan di kiri.</div>}
    </section>
  </div>;
}

export default function AnalystChat() {
  const account = useAccount();
  const [mode, setMode] = useState<"private" | "public">("private");
  if (!account) return null;
  return <div className="flex h-[calc(100dvh-120px-env(safe-area-inset-bottom))] min-h-0 flex-col lg:h-[calc(100dvh-56px)]">
    <nav aria-label="Jenis percakapan" className="grid shrink-0 grid-cols-2 gap-2 border-b border-[var(--ha-line)] px-4 py-2.5">
      {([{id:"private", label:"Private Analyst", icon:ShieldCheck},{id:"public", label:"Public Chat · VVIP", icon:Users}] as const).map(({id,label,icon:Icon}) =>
        <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)} className={"flex items-center justify-center gap-2 rounded-lg border px-2 py-2.5 text-[13px] font-semibold " + (mode === id ? "border-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)] text-[var(--ha-cyan)]" : "border-[var(--ha-line)] text-[var(--ha-muted)] hover:text-[var(--ha-ink)]")}><Icon size={15}/>{label}</button>)}
    </nav>
    <div className="min-h-0 flex-1">{mode === "public" ? <CommunityChat userId={account.userId} isAdmin={account.isAdmin}/> : account.isAdmin ? <AnalystInbox/> : <CustomerChat userId={account.userId}/>}</div>
  </div>;
}
