"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { BookOpenCheck, CheckCircle2, EyeOff, GraduationCap, Loader2, Plus, Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAccount } from "@/components/account/account-context";
import { AcademyOverview } from "./academy";

export type Course = { id: string; title: string; description: string | null; level: "pemula" | "menengah" | "lanjutan"; sort: number; published: boolean; academy_module?: number | null };
const LEVEL: Record<Course["level"], { label: string; tone: string }> = {
  pemula: { label: "Pemula", tone: "text-[var(--ha-bull)] bg-[var(--ha-bull-soft)]" },
  menengah: { label: "Menengah", tone: "text-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)]" },
  lanjutan: { label: "Lanjutan", tone: "text-[var(--ha-warn)] bg-[rgba(245,185,66,.12)]" },
};
const HUES = [195, 152, 265, 32, 330, 175];

function NewCourse({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(""), [description, setDescription] = useState(""), [level, setLevel] = useState<Course["level"]>("pemula");
  const [tier, setTier] = useState<"vip" | "vvip">("vip");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function save() {
    if (!title.trim()) return;
    setBusy(true); setError("");
    const { error: e } = await createClient().from("ha_courses").insert({ title: title.trim(), description: description.trim() || null, level, tier, published: true });
    setBusy(false);
    if (e) { setError(e.message); return; }
    setTitle(""); setDescription(""); setOpen(false); onDone();
  }
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="ha-btn-primary"><Plus size={15}/> Kursus baru</button>;
  return <div className="ha-panel w-full space-y-3 p-4">
    <div className="text-[14px] font-semibold">Kursus baru</div>
    <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Judul, mis. Dasar-dasar Futures" className="ha-input w-full"/>
    <textarea value={description} onChange={e => setDescription(e.target.value)} rows={2} placeholder="Deskripsi singkat" className="ha-input w-full"/>
    <div className="flex flex-wrap items-center gap-2">
      <div className="ha-seg">{(Object.keys(LEVEL) as Course["level"][]).map(l => <button key={l} type="button" aria-pressed={level === l} onClick={() => setLevel(l)}>{LEVEL[l].label}</button>)}</div>
      <div className="ha-seg">{(["vip", "vvip"] as const).map(x => <button key={x} type="button" aria-pressed={tier === x} onClick={() => setTier(x)}>{x === "vip" ? "VIP + VVIP" : "Khusus VVIP"}</button>)}</div>
      <div className="ml-auto flex gap-2">
        <button type="button" onClick={() => setOpen(false)} className="ha-btn-ghost">Batal</button>
        <button type="button" onClick={() => void save()} disabled={busy || !title.trim()} className="ha-btn-primary">{busy ? <Loader2 size={14} className="animate-spin"/> : null}Simpan</button>
      </div>
    </div>
    {error && <p className="text-[12px] text-[var(--ha-bear)]">{error}</p>}
  </div>;
}

export default function CourseLibrary() {
  const account = useAccount();
  const [courses, setCourses] = useState<Course[] | null>(null);
  const [counts, setCounts] = useState<Record<string, { total: number; done: number; minutes: number }>>({});
  const load = useCallback(async () => {
    const db = createClient();
    const [{ data: c }, { data: l }, { data: p }] = await Promise.all([
      db.from("ha_courses").select("id,title,description,level,sort,published,academy_module").order("sort").order("created_at"),
      db.from("ha_lessons").select("id,course_id,minutes,published"),
      db.from("ha_lesson_progress").select("lesson_id"),
    ]);
    const done = new Set((p ?? []).map(x => x.lesson_id as string));
    const next: Record<string, { total: number; done: number; minutes: number }> = {};
    for (const x of (l ?? []) as { id: string; course_id: string; minutes: number | null; published: boolean }[]) {
      const k = next[x.course_id] ??= { total: 0, done: 0, minutes: 0 };
      if (!x.published && !account?.isAdmin) continue;
      k.total++; k.minutes += x.minutes ?? 0; if (done.has(x.id)) k.done++;
    }
    setCounts(next);
    setCourses((c ?? []) as Course[]);
  }, [account?.isAdmin]);
  useEffect(() => { const t = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(t); }, [load]);
  const totalLessons = Object.values(counts).reduce((a, c) => a + c.total, 0);
  const totalDone = Object.values(counts).reduce((a, c) => a + c.done, 0);

  return <main className="min-w-0">
    <header className="sticky top-14 z-30 flex flex-wrap items-center gap-3 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] px-4 py-3 backdrop-blur-xl lg:top-0 lg:px-6">
      <div>
        <h1 className="text-[18px] font-semibold tracking-tight">Course</h1>
        <p className="text-[11px] text-[var(--ha-faint)]">Materi belajar trading dari analyst Hidden Alpha</p>
      </div>
    </header>
    <div className="mx-auto max-w-[1200px] space-y-6 px-4 py-6 lg:px-6">
      <section className="relative overflow-hidden rounded-2xl border border-[var(--ha-line-strong)] bg-[radial-gradient(100%_140%_at_100%_0%,rgba(34,200,245,.16),transparent_55%),var(--ha-surface)] p-6">
        <div className="flex flex-wrap items-center gap-5">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[var(--ha-cyan-soft)] text-[var(--ha-cyan)]"><GraduationCap size={28}/></span>
          <div className="min-w-[220px] flex-1">
            <h2 className="text-[22px] font-semibold tracking-tight">Belajar dari nol sampai mahir</h2>
            <p className="mt-1 text-[14px] text-[var(--ha-muted)]">Materi tersusun bertahap. Tandai setiap materi yang selesai dan lanjutkan kapan saja.</p>
          </div>
          {totalLessons > 0 && <div className="min-w-[200px]">
            <div className="flex justify-between text-[12px] text-[var(--ha-muted)]"><span>Progres kamu</span><b className="text-[var(--ha-ink)]">{totalDone}/{totalLessons} materi</b></div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--ha-raised)]"><div className="h-full rounded-full bg-[linear-gradient(90deg,var(--ha-cyan),var(--ha-bull))]" style={{ width: `${Math.round((totalDone / totalLessons) * 100)}%` }}/></div>
          </div>}
        </div>
      </section>

      <AcademyOverview courseIds={Object.fromEntries((courses ?? []).filter(c => c.academy_module && (c.published || account?.isAdmin)).map(c => [c.academy_module!, c.id]))}/>

      {account?.isAdmin && <div className="flex flex-wrap items-start gap-3"><NewCourse onDone={() => void load()}/>
        <p className="max-w-xl text-[12px] leading-5 text-[var(--ha-faint)]">Mode analyst: buat kursus, lalu buka kursusnya untuk menambah materi (PDF, file PowerPoint .pptx, video atau teks). Untuk tampilan paling rapi di HP, simpan PPT sebagai PDF.</p></div>}

      {courses === null ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map(i => <div key={i} className="ha-skeleton h-52 rounded-2xl"/>)}</div>
        : !courses.length ? <div className="ha-panel px-6 py-14 text-center">
            <BookOpenCheck size={30} className="mx-auto text-[var(--ha-cyan)]"/>
            <p className="mt-3 text-[16px] font-semibold">Materi sedang disiapkan</p>
            <p className="mx-auto mt-1 max-w-md text-[13px] text-[var(--ha-muted)]">Kursus pertama akan muncul di sini. Sambil menunggu, kamu bisa bertanya langsung di Private Analyst.</p>
            <Link href="/analyst" className="ha-btn-ghost mt-4 inline-flex">Buka Private Analyst</Link>
          </div>
        : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {courses.map((c, i) => {
            const k = counts[c.id] ?? { total: 0, done: 0, minutes: 0 };
            const pct = k.total ? Math.round((k.done / k.total) * 100) : 0;
            const hue = HUES[i % HUES.length];
            return <Link key={c.id} href={`/course/${c.id}`} className="group flex flex-col overflow-hidden rounded-2xl border border-[var(--ha-line)] bg-[var(--ha-surface)] transition hover:-translate-y-0.5 hover:border-[var(--ha-line-strong)] hover:shadow-[0_24px_60px_-30px_rgba(34,200,245,.5)]">
              <div className="relative h-28 overflow-hidden" style={{ background: `radial-gradient(120% 120% at 0% 0%, hsl(${hue} 80% 55% / .45), transparent 60%), radial-gradient(100% 100% at 100% 100%, hsl(${(hue + 60) % 360} 70% 50% / .3), transparent 60%), var(--ha-panel-2)` }}>
                <span className="absolute bottom-3 left-4 text-[40px] font-bold leading-none text-white/15">{String(i + 1).padStart(2, "0")}</span>
                {!c.published && <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/50 px-2 py-0.5 text-[10px] text-white"><EyeOff size={11}/>Draft</span>}
                {pct === 100 && <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-[var(--ha-bull)] px-2 py-0.5 text-[10px] font-bold text-[#03121c]"><CheckCircle2 size={11}/>Selesai</span>}
              </div>
              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-center gap-2"><span className={"rounded-full px-2 py-0.5 text-[10px] font-semibold " + LEVEL[c.level].tone}>{LEVEL[c.level].label}</span>
                  <span className="text-[11px] text-[var(--ha-faint)]">{k.total} materi{k.minutes ? ` · ${k.minutes} mnt` : ""}</span></div>
                <h3 className="mt-2 text-[16px] font-semibold leading-snug group-hover:text-[var(--ha-cyan)]">{c.title}</h3>
                {c.description && <p className="mt-1 line-clamp-2 text-[13px] leading-5 text-[var(--ha-muted)]">{c.description}</p>}
                <div className="mt-auto pt-4">
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--ha-raised)]"><div className="h-full rounded-full bg-[var(--ha-cyan)]" style={{ width: `${pct}%` }}/></div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-[var(--ha-faint)]"><span>{pct}% selesai</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[var(--ha-cyan)]"><Sparkles size={11}/>{k.done ? "Lanjutkan" : "Mulai belajar"}</span></div>
                </div>
              </div>
            </Link>;
          })}
        </div>}
    </div>
  </main>;
}
