"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Circle, Eye, EyeOff, FileText, Loader2, Maximize2, MonitorPlay, Plus, Presentation, Trash2, Type, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAccount } from "@/components/account/account-context";
import RichText from "./rich-text";
import { signedUrl, uploadContent } from "./content-upload";
import type { Course } from "./course-library";
import { ModuleQuiz, ModuleTask, useAcademyProgress } from "./academy";

type Lesson = { id: string; course_id: string; title: string; kind: "pdf" | "slides" | "video" | "text"; file_path: string | null;
  video_url: string | null; body: string | null; minutes: number | null; sort: number; published: boolean };
const KIND = { pdf: { label: "PDF", icon: FileText }, slides: { label: "Slide", icon: Presentation }, video: { label: "Video", icon: MonitorPlay }, text: { label: "Bacaan", icon: Type } };

/** YouTube / Vimeo links become embeds; anything else plays as a video file. */
function embedUrl(url: string): { kind: "iframe" | "video"; src: string } {
  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/);
  if (yt) return { kind: "iframe", src: `https://www.youtube-nocookie.com/embed/${yt[1]}` };
  const vm = url.match(/vimeo\.com\/(\d+)/);
  if (vm) return { kind: "iframe", src: `https://player.vimeo.com/video/${vm[1]}` };
  return { kind: "video", src: url };
}

function Viewer({ lesson }: { lesson: Lesson }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    const t = window.setTimeout(() => { setUrl(null); setFailed(false); }, 0);
    if (lesson.file_path) signedUrl(lesson.file_path).then(u => { if (alive) { if (u) setUrl(u); else setFailed(true); } });
    return () => { alive = false; window.clearTimeout(t); };
  }, [lesson.file_path]);
  const frame = "h-[70vh] w-full rounded-xl border border-[var(--ha-line)] bg-white md:h-[min(78vh,820px)]";
  if (lesson.kind === "video" && lesson.video_url) {
    const e = embedUrl(lesson.video_url);
    return <div className="aspect-video w-full overflow-hidden rounded-xl border border-[var(--ha-line)] bg-black">
      {e.kind === "iframe" ? <iframe src={e.src} title={lesson.title} className="h-full w-full" allow="encrypted-media; fullscreen; picture-in-picture" allowFullScreen/>
        : <video src={e.src} controls className="h-full w-full"/>}
    </div>;
  }
  if (lesson.kind === "text") return null;
  if (failed) return <p className="rounded-xl border border-dashed border-[var(--ha-line-strong)] p-6 text-center text-[13px] text-[var(--ha-muted)]">File materi belum bisa dibuka. Coba muat ulang halaman.</p>;
  if (!url) return <div className="ha-skeleton h-[60vh] w-full rounded-xl"/>;
  const pptx = lesson.kind === "slides" && /\.pptx?$/i.test(lesson.file_path ?? "");
  const src = pptx ? `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}` : `${url}#view=FitH&toolbar=1`;
  return <div>
    {!pptx && <a href={url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-xl border border-[var(--ha-line-strong)] bg-[var(--ha-panel-2)] p-4 md:hidden">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[var(--ha-cyan-soft)] text-[var(--ha-cyan)]"><FileText size={22}/></span>
      <span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold">Baca materi (PDF)</span><span className="block text-[12px] text-[var(--ha-faint)]">Terbuka layar penuh, bisa di-zoom</span></span>
      <Maximize2 size={16} className="text-[var(--ha-cyan)]"/>
    </a>}
    <iframe src={src} title={lesson.title} className={(pptx ? "" : "hidden md:block ") + frame} allowFullScreen/>
    <div className={"mt-2 justify-end " + (pptx ? "flex" : "hidden md:flex")}>
      <a href={pptx ? src : url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--ha-cyan)] hover:underline"><Maximize2 size={13}/>Buka layar penuh</a>
    </div>
  </div>;
}

function LessonEditor({ courseId, nextSort, onDone }: { courseId: string; nextSort: number; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(""), [kind, setKind] = useState<Lesson["kind"]>("pdf");
  const [file, setFile] = useState<File | null>(null), [video, setVideo] = useState(""), [body, setBody] = useState(""), [minutes, setMinutes] = useState("");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function save() {
    setBusy(true); setError("");
    try {
      let file_path: string | null = null;
      if ((kind === "pdf" || kind === "slides")) {
        if (!file) throw new Error("Pilih file dulu.");
        file_path = await uploadContent("course", file);
      }
      if (kind === "video" && !/^https:\/\//.test(video)) throw new Error("Link video harus diawali https://");
      const { error: e } = await createClient().from("ha_lessons").insert({ course_id: courseId, title: title.trim(), kind, file_path,
        video_url: kind === "video" ? video.trim() : null, body: body.trim() || null, minutes: Number(minutes) || null, sort: nextSort });
      if (e) throw new Error(e.message);
      setTitle(""); setFile(null); setVideo(""); setBody(""); setMinutes(""); setOpen(false); onDone();
    } catch (e) { setError(e instanceof Error ? e.message : "Gagal menyimpan"); }
    setBusy(false);
  }
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="ha-btn-ghost w-full"><Plus size={14}/> Tambah materi</button>;
  return <div className="space-y-2.5 rounded-xl border border-[var(--ha-line-strong)] bg-[var(--ha-bg)] p-3">
    <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Judul materi" className="ha-input w-full"/>
    <div className="ha-seg w-full overflow-x-auto">{(Object.keys(KIND) as Lesson["kind"][]).map(k => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{KIND[k].label}</button>)}</div>
    {(kind === "pdf" || kind === "slides") && <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-[var(--ha-line-strong)] px-3 py-3 text-[12px] text-[var(--ha-muted)] hover:border-[var(--ha-cyan)]">
      <Upload size={14}/>{file ? file.name : kind === "pdf" ? "Pilih file PDF" : "Pilih file .pptx (atau PDF)"}
      <input type="file" className="hidden" accept={kind === "pdf" ? "application/pdf" : ".pptx,.ppt,application/pdf"} onChange={e => setFile(e.target.files?.[0] ?? null)}/>
    </label>}
    {kind === "video" && <input value={video} onChange={e => setVideo(e.target.value)} placeholder="Link YouTube, Vimeo atau file video (https://…)" className="ha-input w-full"/>}
    <textarea value={body} onChange={e => setBody(e.target.value)} rows={kind === "text" ? 8 : 3} placeholder={kind === "text" ? "Isi materi. Pakai # judul, - poin, **tebal**" : "Catatan singkat (opsional)"} className="ha-input w-full"/>
    <div className="flex items-center gap-2">
      <input value={minutes} onChange={e => setMinutes(e.target.value.replace(/\D/g, ""))} placeholder="Menit" className="ha-input w-20"/>
      <button type="button" onClick={() => setOpen(false)} className="ha-btn-ghost ml-auto">Batal</button>
      <button type="button" onClick={() => void save()} disabled={busy || !title.trim()} className="ha-btn-primary">{busy && <Loader2 size={14} className="animate-spin"/>}Simpan</button>
    </div>
    {error && <p className="text-[12px] text-[var(--ha-bear)]">{error}</p>}
  </div>;
}

export default function CoursePlayer({ id }: { id: string }) {
  const account = useAccount();
  const admin = Boolean(account?.isAdmin);
  const [course, setCourse] = useState<Course | null | undefined>(undefined);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [active, setActive] = useState<string | null>(null);
  const [tab, setTab] = useState<"materi" | "kuis" | "tugas">("materi");
  const academy = useAcademyProgress();
  const load = useCallback(async () => {
    const db = createClient();
    const [{ data: c }, { data: l }, { data: p }] = await Promise.all([
      db.from("ha_courses").select("id,title,description,level,sort,published,academy_module").eq("id", id).maybeSingle(),
      db.from("ha_lessons").select("id,course_id,title,kind,file_path,video_url,body,minutes,sort,published").eq("course_id", id).order("sort").order("created_at"),
      db.from("ha_lesson_progress").select("lesson_id"),
    ]);
    setCourse((c as Course | null) ?? null);
    const list = (l ?? []) as Lesson[];
    setLessons(list);
    const d = new Set((p ?? []).map(x => x.lesson_id as string));
    setDone(d);
    setActive(prev => prev && list.some(x => x.id === prev) ? prev : (list.find(x => !d.has(x.id)) ?? list[0])?.id ?? null);
  }, [id]);
  useEffect(() => { const t = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(t); }, [load]);
  const idx = lessons.findIndex(l => l.id === active);
  const lesson = idx >= 0 ? lessons[idx] : null;
  const pct = useMemo(() => lessons.length ? Math.round((lessons.filter(l => done.has(l.id)).length / lessons.length) * 100) : 0, [lessons, done]);

  async function toggleDone(l: Lesson) {
    const db = createClient();
    const next = new Set(done);
    if (done.has(l.id)) { next.delete(l.id); await db.from("ha_lesson_progress").delete().eq("lesson_id", l.id).eq("user_id", account!.userId); }
    else { next.add(l.id); await db.from("ha_lesson_progress").insert({ lesson_id: l.id, user_id: account!.userId }); }
    setDone(next);
    if (!done.has(l.id) && idx < lessons.length - 1) setActive(lessons[idx + 1].id);
  }
  async function adminPatch(table: "ha_courses" | "ha_lessons", rowId: string, patch: Record<string, unknown>) {
    await createClient().from(table).update(patch).eq("id", rowId); void load();
  }
  async function adminDelete(l: Lesson) {
    if (!window.confirm(`Hapus materi "${l.title}"?`)) return;
    const db = createClient();
    await db.from("ha_lessons").delete().eq("id", l.id);
    if (l.file_path) await db.storage.from("ha-content").remove([l.file_path]);
    void load();
  }

  if (course === undefined) return <div className="px-6 py-10"><div className="ha-skeleton h-10 w-60"/><div className="ha-skeleton mt-6 h-[60vh] w-full rounded-xl"/></div>;
  if (course === null) return <div className="px-6 py-16 text-center"><p className="text-[16px] font-semibold">Kursus tidak ditemukan</p><Link href="/course" className="ha-btn-ghost mt-4 inline-flex">Kembali ke Course</Link></div>;

  return <main className="min-w-0">
    <header className="sticky top-14 z-30 flex flex-wrap items-center gap-3 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] px-4 py-3 backdrop-blur-xl lg:top-0 lg:px-6">
      <Link href="/course" className="rounded-lg border border-[var(--ha-line)] p-1.5 text-[var(--ha-muted)] hover:text-[var(--ha-ink)]" aria-label="Kembali"><ArrowLeft size={16}/></Link>
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-[16px] font-semibold">{course.title}</h1>
        <div className="mt-1 flex items-center gap-2"><div className="h-1.5 w-40 overflow-hidden rounded-full bg-[var(--ha-raised)]"><div className="h-full rounded-full bg-[var(--ha-cyan)]" style={{ width: `${pct}%` }}/></div>
          <span className="text-[11px] text-[var(--ha-faint)]">{pct}% selesai</span></div>
      </div>
      {admin && <button type="button" onClick={() => void adminPatch("ha_courses", course.id, { published: !course.published })} className="ha-btn-ghost">
        {course.published ? <><Eye size={14}/>Tayang</> : <><EyeOff size={14}/>Draft</>}</button>}
    </header>

    {course.academy_module ? <div className="border-b border-[var(--ha-line)] px-4 py-2 lg:px-6"><div className="ha-seg">
      {([["materi", "Materi"], ["kuis", "Kuis"], ["tugas", "Tugas"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{l}
        {k === "kuis" && academy.data?.modules[course.academy_module! - 1]?.passed ? " ✓" : ""}</button>)}
    </div></div> : null}
    {course.academy_module && tab !== "materi" ? <div className="mx-auto max-w-[860px] px-4 py-5 lg:px-6">
      {tab === "kuis" ? <ModuleQuiz key={course.academy_module} module={course.academy_module} onPassed={() => void academy.reload()}/>
        : <ModuleTask module={course.academy_module} progress={academy.data?.modules[course.academy_module - 1]} onSent={() => void academy.reload()}/>}
    </div> :
    <div className="mx-auto grid max-w-[1500px] gap-5 px-4 py-5 lg:grid-cols-[300px_minmax(0,1fr)] lg:px-6">
      <aside className="order-2 space-y-2 lg:sticky lg:top-6 lg:order-none lg:self-start">
        {course.description && <p className="pb-2 text-[13px] leading-5 text-[var(--ha-muted)]">{course.description}</p>}
        <ol className="space-y-1">
          {lessons.map((l, i) => {
            const Icon = KIND[l.kind].icon, isDone = done.has(l.id);
            return <li key={l.id}><button type="button" onClick={() => setActive(l.id)}
              className={"flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition " + (l.id === active ? "bg-[var(--ha-cyan-soft)] shadow-[inset_0_0_0_1px_rgba(34,200,245,.35)]" : "hover:bg-[var(--ha-raised)]")}>
              {isDone ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-[var(--ha-bull)]"/> : <Circle size={18} className="mt-0.5 shrink-0 text-[var(--ha-faint)]"/>}
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium leading-snug">{i + 1}. {l.title}{!l.published && <span className="ml-1 text-[10px] text-[var(--ha-warn)]">(draft)</span>}</span>
                <span className="mt-0.5 flex items-center gap-1 text-[11px] text-[var(--ha-faint)]"><Icon size={11}/>{KIND[l.kind].label}{l.minutes ? ` · ${l.minutes} mnt` : ""}</span>
              </span>
            </button></li>;
          })}
        </ol>
        {!lessons.length && <p className="rounded-xl border border-dashed border-[var(--ha-line-strong)] px-4 py-6 text-center text-[13px] text-[var(--ha-muted)]">Materi segera hadir.</p>}
        {admin && <LessonEditor courseId={course.id} nextSort={(lessons.at(-1)?.sort ?? 0) + 10} onDone={() => void load()}/>}
      </aside>

      <section className="order-1 min-w-0 lg:order-none">
        {lesson ? <article className="space-y-4">
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--ha-cyan)]">Materi {idx + 1} dari {lessons.length}</div>
              <h2 className="mt-1 text-[20px] font-semibold tracking-tight md:text-[24px]">{lesson.title}</h2>
            </div>
            {admin && <div className="flex gap-2">
              <button type="button" onClick={() => void adminPatch("ha_lessons", lesson.id, { published: !lesson.published })} className="ha-btn-ghost">{lesson.published ? <Eye size={14}/> : <EyeOff size={14}/>}</button>
              <button type="button" onClick={() => void adminDelete(lesson)} className="ha-btn-ghost text-[var(--ha-bear)]" aria-label="Hapus materi"><Trash2 size={14}/></button>
            </div>}
          </div>
          <Viewer lesson={lesson}/>
          {lesson.body && <div className="ha-panel p-5"><RichText text={lesson.body}/></div>}
          <div className="flex flex-wrap items-center gap-3 border-t border-[var(--ha-line)] pt-4">
            <button type="button" disabled={idx <= 0} onClick={() => setActive(lessons[idx - 1].id)} className="ha-btn-ghost disabled:opacity-40"><ArrowLeft size={14}/>Sebelumnya</button>
            <button type="button" onClick={() => void toggleDone(lesson)} className={done.has(lesson.id) ? "ha-btn-ghost" : "ha-btn-primary"}>
              <CheckCircle2 size={15}/>{done.has(lesson.id) ? "Sudah selesai" : "Tandai selesai"}</button>
            <button type="button" disabled={idx >= lessons.length - 1} onClick={() => setActive(lessons[idx + 1].id)} className="ha-btn-ghost ml-auto disabled:opacity-40">Berikutnya<ArrowRight size={14}/></button>
          </div>
          {course.academy_module && pct === 100 && <div className="ha-panel flex flex-wrap items-center gap-3 p-4 text-[13px]">
            <span className="flex-1">Materi selesai. Uji pemahamanmu dengan kuis 10 soal.</span>
            <button type="button" onClick={() => { setTab("kuis"); window.scrollTo({ top: 0 }); }} className="ha-btn-primary">Mulai kuis<ArrowRight size={14}/></button>
          </div>}
        </article> : <div className="ha-panel px-6 py-16 text-center text-[13px] text-[var(--ha-muted)]">Pilih materi di kiri.</div>}
      </section>
    </div>}
  </main>;
}
