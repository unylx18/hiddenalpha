"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Award, CheckCircle2, ClipboardCheck, Clock, Gift, Loader2, Lock, Medal, RotateCcw, Send, Upload, XCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAccount } from "@/components/account/account-context";
import { BADGES, MODULES, PASS_SCORE, badgesFor, nextBadge } from "@/lib/academy/modules";

export type ModuleProgress = { module: number; best: number | null; passed: boolean; attempts: number; last_at: string | null; last_passed: boolean | null;
  task: "pending" | "approved" | "rejected" | null; feedback: string | null };
export type AcademyProgress = { modules: ModuleProgress[]; passed_count: number; reward_days: number; reward_tier: "vip" | "vvip"; graduates: number;
  certificate: { code: string; full_name: string; issued_at: string; reward_days: number | null; reward_at: string | null } | null };

const BADGE_TONE: Record<string, string> = {
  Bronze: "from-[#b87333] to-[#7a4a21]", Silver: "from-[#cfd8e3] to-[#7d8a99]", Gold: "from-[#f5c542] to-[#a77b12]",
  Platinum: "from-[#7fe7ff] to-[#2a8fb0]", Diamond: "from-[#c9a5ff] to-[#22c8f5]",
};

export function useAcademyProgress() {
  const [data, setData] = useState<AcademyProgress | null>(null);
  const load = useCallback(async () => {
    const { data: d } = await createClient().rpc("ha_academy_progress");
    if (d) setData(d as AcademyProgress);
  }, []);
  useEffect(() => { const t = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(t); }, [load]);
  return { data, reload: load };
}

export const canOpenModule = (n: number, membership: string | undefined, admin: boolean) =>
  admin || (n <= 6 ? membership === "vip" || membership === "vvip" : membership === "vvip");

export function BadgeChip({ name, tier, small }: { name: string; tier: string; small?: boolean }) {
  return <span className={"inline-flex items-center gap-1 rounded-full bg-gradient-to-br px-2 py-0.5 font-semibold text-[#03121c] " + (BADGE_TONE[tier] ?? "") + (small ? " text-[10px]" : " text-[11px]")}>
    <Medal size={small ? 10 : 12}/>{name}</span>;
}

/** Academy summary on the course library: badges, roadmap of 12 modules, certificate and reward. */
export function AcademyOverview({ courseIds }: { courseIds: Record<number, string> }) {
  const account = useAccount();
  const admin = Boolean(account?.isAdmin);
  const { data, reload } = useAcademyProgress();
  const [name, setName] = useState(account?.displayName ?? "");
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const passed = data?.passed_count ?? 0;
  const earned = badgesFor(passed), next = nextBadge(passed);
  const byModule = new Map((data?.modules ?? []).map(m => [m.module, m]));

  async function claim() {
    setBusy(true); setErr("");
    const { error } = await createClient().rpc("ha_academy_claim_certificate", { p_name: name });
    setBusy(false);
    if (error) { setErr(/bad_name/.test(error.message) ? "Nama 2–80 karakter." : "Belum bisa klaim. Pastikan 12 kuis sudah lulus."); return; }
    await reload();
  }

  return <section className="space-y-4">
    <div className="ha-panel p-5">
      <div className="flex flex-wrap items-center gap-4">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[var(--ha-cyan-soft)] text-[var(--ha-cyan)]"><Award size={24}/></span>
        <div className="min-w-[220px] flex-1">
          <h2 className="text-[17px] font-semibold">Hidden Alpha Academy</h2>
          <p className="text-[12px] leading-5 text-[var(--ha-muted)]">Pelajari materi, lulus kuis tiap modul (minimal {PASS_SCORE}/10), kerjakan tugas praktik. Badge terbuka di 1, 3, 6, 9 dan 12 modul.</p>
        </div>
        <div className="text-right">
          <div className="text-[24px] font-bold leading-none">{passed}<span className="text-[14px] text-[var(--ha-faint)]">/12</span></div>
          <div className="text-[11px] text-[var(--ha-faint)]">modul lulus</div>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-12 gap-1">
        {MODULES.map(m => <div key={m.n} title={`${m.n}. ${m.title}`} className={"h-2 rounded-full " + (byModule.get(m.n)?.passed ? "bg-[var(--ha-bull)]" : "bg-[var(--ha-raised)]")}/>)}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {BADGES.map(b => earned.some(e => e.id === b.id)
          ? <BadgeChip key={b.id} name={b.name} tier={b.tier}/>
          : <span key={b.id} className="inline-flex items-center gap-1 rounded-full border border-dashed border-[var(--ha-line-strong)] px-2 py-0.5 text-[11px] text-[var(--ha-faint)]"><Lock size={10}/>{b.name} · {b.at} modul</span>)}
      </div>
      {next && <p className="mt-2 text-[12px] text-[var(--ha-muted)]">Badge berikutnya: <b className="text-[var(--ha-ink)]">{next.name}</b>, tinggal {next.at - passed} modul lagi.</p>}
      <p className="mt-2 text-[11px] text-[var(--ha-faint)]">Badge dan sertifikat adalah pencapaian edukasi internal Hidden Alpha, bukan sertifikasi profesional atau izin sebagai penasihat keuangan.</p>
    </div>

    {data && <div className="ha-panel p-5">
      {data.certificate ? <div className="flex flex-wrap items-center gap-3">
        <Gift size={20} className="text-[var(--ha-cyan)]"/>
        <div className="min-w-[220px] flex-1 text-[13px]">
          <b>Sertifikat {data.certificate.code}</b> atas nama {data.certificate.full_name}.
          <span className="block text-[12px] text-[var(--ha-muted)]">{data.certificate.reward_at
            ? `Hadiah ${data.certificate.reward_days} hari ${data.reward_tier.toUpperCase()} sudah ditambahkan.`
            : `Hadiah ${data.reward_days} hari ${data.reward_tier.toUpperCase()} cair setelah tugas capstone (modul 12) disetujui admin.`}</span>
        </div>
        <Link href={`/verify/${data.certificate.code}`} className="ha-btn-primary">Lihat sertifikat</Link>
      </div>
      : passed >= 12 ? <div className="space-y-2">
        <p className="text-[13px]"><b>Selamat, 12 modul lulus.</b> Tulis nama yang akan tercetak di sertifikat.</p>
        <div className="flex flex-wrap gap-2">
          <input value={name} onChange={e => setName(e.target.value)} maxLength={80} placeholder="Nama lengkap" className="ha-input min-w-[220px] flex-1"/>
          <button type="button" onClick={() => void claim()} disabled={busy || name.trim().length < 2} className="ha-btn-primary">{busy && <Loader2 size={14} className="animate-spin"/>}Klaim sertifikat</button>
        </div>
        {err && <p className="text-[12px] text-[var(--ha-bear)]">{err}</p>}
      </div>
      : <p className="flex items-start gap-2 text-[13px] text-[var(--ha-muted)]"><Gift size={16} className="mt-0.5 shrink-0 text-[var(--ha-cyan)]"/>
          Lulus 12 kuis untuk sertifikat dengan kode verifikasi. Setelah tugas capstone disetujui, kamu dapat {data.reward_days} hari {data.reward_tier.toUpperCase()} gratis.
          {data.graduates > 0 && ` ${data.graduates} member sudah lulus.`}</p>}
    </div>}

    <ol className="grid gap-2 md:grid-cols-2">
      {MODULES.map(m => {
        const p = byModule.get(m.n), open = canOpenModule(m.n, account?.membership, admin), id = courseIds[m.n];
        const body = <>
          <span className={"grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[12px] font-bold " + (p?.passed ? "bg-[var(--ha-bull)] text-[#03121c]" : "bg-[var(--ha-raised)] text-[var(--ha-muted)]")}>
            {p?.passed ? <CheckCircle2 size={16}/> : String(m.n).padStart(2, "0")}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold">{m.title}</span>
            <span className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] text-[var(--ha-faint)]">
              <span>{p?.best != null ? `Kuis terbaik ${p.best}/10` : "Kuis belum dikerjakan"}</span>
              {p?.task && <span className={p.task === "approved" ? "text-[var(--ha-bull)]" : p.task === "rejected" ? "text-[var(--ha-bear)]" : ""}>
                Tugas {p.task === "approved" ? "disetujui" : p.task === "rejected" ? "perlu revisi" : "menunggu review"}</span>}
            </span>
          </span>
          {!open ? <span className="inline-flex items-center gap-1 rounded-full bg-[rgba(167,139,250,.15)] px-2 py-0.5 text-[10px] font-semibold text-[#c4b5fd]"><Lock size={10}/>VVIP</span>
            : !id ? <span className="text-[10px] text-[var(--ha-faint)]">Segera</span> : null}
        </>;
        const cls = "flex items-center gap-3 rounded-xl border border-[var(--ha-line)] bg-[var(--ha-surface)] px-3 py-2.5";
        return <li key={m.n}>{open && id ? <Link href={`/course/${id}`} className={cls + " transition hover:border-[var(--ha-line-strong)]"}>{body}</Link>
          : !open ? <Link href="/billing?tier=vvip" className={cls + " opacity-80"}>{body}</Link>
          : <div className={cls + " opacity-70"}>{body}</div>}</li>;
      })}
    </ol>
  </section>;
}

type QuizQ = { idx: number; question: string; options: string[] };
type QuizResult = { score: number; total: number; passed: boolean; passed_modules: number;
  results: { idx: number; given: number; answer: number; correct: boolean; explanation: string }[] };

function quizError(message: string) {
  const cd = /academy_cooldown:(\d+)/.exec(message);
  if (cd) return `Tunggu ${cd[1]} menit sebelum mencoba lagi. Pakai waktunya untuk membaca ulang materi.`;
  if (/daily_limit/.test(message)) return "Batas 15 percobaan per 24 jam tercapai. Coba lagi besok.";
  if (/locked/.test(message)) return "Modul ini terkunci untuk paketmu.";
  if (/incomplete/.test(message)) return "Jawab semua soal dulu.";
  return "Gagal mengirim jawaban. Coba lagi.";
}

/** Quiz for one Academy module. Answers are graded on the server. */
export function ModuleQuiz({ module, onPassed }: { module: number; onPassed?: () => void }) {
  const [qs, setQs] = useState<QuizQ[] | null>(null);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [result, setResult] = useState<QuizResult | null>(null);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const [started, setStarted] = useState(false);

  async function start() {
    setErr(""); setResult(null); setAnswers({}); setStarted(true);
    const { data, error } = await createClient().rpc("ha_academy_quiz", { p_module: module });
    if (error) { setErr(quizError(error.message)); return; }
    setQs((data ?? []) as QuizQ[]);
  }
  async function submit() {
    if (!qs) return;
    setBusy(true); setErr("");
    const arr = qs.map(q => answers[q.idx] ?? -1);
    const { data, error } = await createClient().rpc("ha_academy_submit_quiz", { p_module: module, p_answers: arr });
    setBusy(false);
    if (error) { setErr(quizError(error.message)); return; }
    const r = data as QuizResult;
    setResult(r);
    if (r.passed) onPassed?.();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (!started) return <div className="ha-panel p-5 text-[13px] leading-6 text-[var(--ha-muted)]">
    <p><b className="text-[var(--ha-ink)]">Kuis modul {module}:</b> 10 soal pilihan ganda, lulus minimal {PASS_SCORE}/10. Jawaban dinilai setelah dikirim, lengkap dengan pembahasan.
      Kalau belum lulus, tunggu 10 menit lalu coba lagi.</p>
    <button type="button" onClick={() => void start()} className="ha-btn-primary mt-3"><ClipboardCheck size={15}/>Mulai kuis</button>
  </div>;
  if (err && !qs) return <p className="ha-panel p-5 text-[13px] text-[var(--ha-bear)]">{err}</p>;
  if (!qs) return <div className="ha-skeleton h-60 rounded-xl"/>;
  if (!qs.length) return <p className="ha-panel p-5 text-[13px] text-[var(--ha-muted)]">Kuis modul ini sedang disiapkan.</p>;

  const resultBy = new Map(result?.results.map(r => [r.idx, r]) ?? []);
  const answered = qs.filter(q => answers[q.idx] !== undefined).length;
  return <div className="space-y-4">
    {result && <div className={"ha-panel p-5 " + (result.passed ? "shadow-[inset_0_0_0_1px_rgba(46,212,122,.45)]" : "shadow-[inset_0_0_0_1px_rgba(255,92,108,.4)]")}>
      <div className="flex flex-wrap items-center gap-3">
        {result.passed ? <CheckCircle2 size={22} className="text-[var(--ha-bull)]"/> : <XCircle size={22} className="text-[var(--ha-bear)]"/>}
        <div className="flex-1 text-[14px]"><b>Skor {result.score}/{result.total}</b> · {result.passed ? "Lulus!" : `Belum lulus (minimal ${PASS_SCORE}).`}
          {result.passed && <span className="block text-[12px] text-[var(--ha-muted)]">Total {result.passed_modules}/12 modul lulus. Lanjutkan dengan tugas praktik di tab Tugas.</span>}</div>
        {!result.passed && <button type="button" onClick={() => void start()} className="ha-btn-ghost"><RotateCcw size={14}/>Ulangi (setelah 10 menit)</button>}
      </div>
    </div>}
    {qs.map((q, i) => {
      const r = resultBy.get(q.idx);
      return <fieldset key={q.idx} className="ha-panel p-4" disabled={Boolean(result)}>
        <legend className="sr-only">Soal {i + 1}</legend>
        <p className="text-[14px] font-medium leading-6"><span className="mr-1 text-[var(--ha-cyan)]">{i + 1}.</span>{q.question}</p>
        <div className="mt-3 grid gap-2">
          {q.options.map((o, k) => {
            const chosen = answers[q.idx] === k;
            const tone = r ? (k === r.answer ? "border-[var(--ha-bull)] bg-[var(--ha-bull-soft)]" : chosen ? "border-[var(--ha-bear)] bg-[rgba(255,92,108,.1)]" : "border-[var(--ha-line)]")
              : chosen ? "border-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)]" : "border-[var(--ha-line)] hover:border-[var(--ha-line-strong)]";
            return <label key={k} className={"flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-[13px] leading-5 transition " + tone}>
              <input type="radio" name={`q${q.idx}`} checked={chosen} onChange={() => setAnswers(a => ({ ...a, [q.idx]: k }))} className="mt-1 accent-[var(--ha-cyan)]"/>
              <span><b className="mr-1">{"ABCD"[k]}.</b>{o}</span>
            </label>;
          })}
        </div>
        {r && <p className="mt-3 rounded-lg bg-[var(--ha-raised)] px-3 py-2 text-[12px] leading-5 text-[var(--ha-muted)]"><b className={r.correct ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]"}>{r.correct ? "Benar." : "Kurang tepat."}</b> {r.explanation}</p>}
      </fieldset>;
    })}
    {!result && <div className="sticky bottom-3 z-10 flex items-center gap-3 rounded-xl border border-[var(--ha-line-strong)] bg-[rgba(3,9,15,.92)] px-4 py-3 backdrop-blur">
      <span className="text-[12px] text-[var(--ha-muted)]">{answered}/{qs.length} dijawab</span>
      {err && <span className="text-[12px] text-[var(--ha-bear)]">{err}</span>}
      <button type="button" onClick={() => void submit()} disabled={busy || answered < qs.length} className="ha-btn-primary ml-auto">{busy && <Loader2 size={14} className="animate-spin"/>}Kirim jawaban</button>
    </div>}
  </div>;
}

/** Practical task for one Academy module: text plus an optional screenshot, reviewed by the admin. */
export function ModuleTask({ module, progress, onSent }: { module: number; progress: ModuleProgress | undefined; onSent: () => void }) {
  const account = useAccount();
  const m = MODULES.find(x => x.n === module)!;
  const [body, setBody] = useState(""), [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  async function send() {
    if (!account) return;
    setBusy(true); setMsg("");
    const db = createClient();
    let path: string | null = null;
    if (file) {
      if (file.size > 5 * 1024 * 1024) { setBusy(false); setMsg("File maksimal 5 MB."); return; }
      const ext = (file.name.split(".").pop() ?? "png").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "png";
      path = `${account.userId}/m${module}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
      const { error } = await db.storage.from("academy-submissions").upload(path, file, { contentType: file.type || undefined });
      if (error) { setBusy(false); setMsg("Upload gagal: " + error.message); return; }
    }
    const { error } = await db.rpc("ha_academy_submit_task", { p_module: module, p_body: body, p_file_path: path });
    setBusy(false);
    if (error) { setMsg(/short/.test(error.message) ? "Tulis minimal 40 karakter: level, alasan, invalidation dan hasilnya." : "Gagal mengirim. Coba lagi."); return; }
    setBody(""); setFile(null); setMsg("Terkirim. Admin akan meninjau tugasmu."); onSent();
  }
  return <div className="space-y-3">
    <div className="ha-panel p-5">
      <div className="text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--ha-cyan)]">Tugas praktik</div>
      <p className="mt-2 text-[13px] leading-6">{m.practice}</p>
      <p className="mt-2 text-[12px] text-[var(--ha-faint)]">Latihan memakai paper trading atau bar replay, bukan uang sungguhan.{module === 12 && " Ini capstone: hadiah Academy cair setelah tugas ini disetujui."}</p>
    </div>
    {progress?.task && <div className="ha-panel flex items-start gap-2 p-4 text-[13px]">
      {progress.task === "approved" ? <CheckCircle2 size={16} className="mt-0.5 text-[var(--ha-bull)]"/> : progress.task === "rejected" ? <XCircle size={16} className="mt-0.5 text-[var(--ha-bear)]"/> : <Clock size={16} className="mt-0.5 text-[var(--ha-warn)]"/>}
      <div>Status: <b>{progress.task === "approved" ? "Disetujui" : progress.task === "rejected" ? "Perlu revisi" : "Menunggu review"}</b>
        {progress.feedback && <p className="mt-1 text-[12px] text-[var(--ha-muted)]">Catatan admin: {progress.feedback}</p>}</div>
    </div>}
    {progress?.task !== "approved" && <div className="ha-panel space-y-3 p-5">
      <textarea value={body} onChange={e => setBody(e.target.value)} rows={7} maxLength={6000} className="ha-input w-full"
        placeholder="Tulis hasil latihanmu: pair & timeframe, level yang kamu tandai, alasan, entry/SL/TP hipotetis, invalidation, lalu apa yang terjadi dan pelajarannya."/>
      <div className="flex flex-wrap items-center gap-2">
        <label className="ha-btn-ghost cursor-pointer"><Upload size={14}/>{file ? file.name.slice(0, 28) : "Screenshot (opsional)"}
          <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" className="hidden" onChange={e => setFile(e.target.files?.[0] ?? null)}/></label>
        <button type="button" onClick={() => void send()} disabled={busy || body.trim().length < 40} className="ha-btn-primary ml-auto">{busy ? <Loader2 size={14} className="animate-spin"/> : <Send size={14}/>}Kirim tugas</button>
      </div>
      {msg && <p className="text-[12px] text-[var(--ha-muted)]">{msg}</p>}
    </div>}
  </div>;
}
