"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight, BellRing, BookOpen, CalendarClock, Check, Compass, GraduationCap, LayoutDashboard, Newspaper, Radar, Search, ShieldCheck, Telescope, type LucideIcon } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { GUIDE, nextChapter, type GuideSlug } from "@/lib/guide/chapters";
import { guideContent } from "@/lib/guide/content";
import { useGuideProgress } from "./use-guide-progress";

const ICON: Record<GuideSlug, LucideIcon> = {
  mulai: Compass, radar: Radar, sinyal: BellRing, risiko: ShieldCheck, news: Newspaper, kalender: CalendarClock, outlook: Telescope, terminal: LayoutDashboard, jurnal: BookOpen, academy: GraduationCap,
};
const ROUTINE = ["/radar", "/calendar", "/news", "/outlook", "/signals", "/journal"] as const;

function Glossary() {
  const { t, locale } = useI18n();
  const l = t.learn, all = guideContent[locale].glossary;
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const rows = useMemo(() => all.filter(g => !q || (g.term + " " + g.text).toLowerCase().includes(q)), [all, q]);
  return <section id="istilah" className="scroll-mt-32">
    <h2 className="text-[18px] font-semibold tracking-tight">{l.glossaryTitle}</h2>
    <label className="mt-3 flex items-center gap-2 rounded-xl border border-[var(--ha-line-strong)] bg-[var(--ha-surface)] px-3 focus-within:border-[var(--ha-cyan)]">
      <Search size={16} className="shrink-0 text-[var(--ha-muted)]"/>
      <input value={query} onChange={e => setQuery(e.target.value)} placeholder={l.glossarySearch} aria-label={l.glossarySearch} className="min-w-0 flex-1 bg-transparent py-3 text-[14px] outline-none placeholder:text-[var(--ha-muted)]"/>
    </label>
    {rows.length ? <dl className="mt-4 grid gap-x-8 md:grid-cols-2">
      {rows.map(g => <div key={g.term} className="border-b border-[var(--ha-line)] py-3">
        <dt><Link href={`/guide/${g.chapter}`} className="text-[14px] font-semibold underline decoration-[var(--ha-line-strong)] underline-offset-4 hover:text-[var(--ha-cyan)]">{g.term}</Link></dt>
        <dd className="mt-1 text-[13px] leading-5 text-[var(--ha-muted)]">{g.text}</dd>
      </div>)}
    </dl> : <p className="py-8 text-center text-[13px] text-[var(--ha-muted)]">{l.glossaryEmpty}</p>}
  </section>;
}

export default function GuideHome() {
  const { t, locale } = useI18n();
  const l = t.learn, chapters = guideContent[locale].chapters;
  const { done } = useGuideProgress();
  const next = nextChapter(done);
  const days = [1, 2, 3] as const;

  return <main className="min-w-0">
    <header className="sticky top-14 z-30 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] px-4 py-3 backdrop-blur-xl lg:top-0 lg:px-6">
      <h1 className="text-[18px] font-semibold tracking-tight">{l.title}</h1>
      <p className="text-[12px] text-[var(--ha-muted)]">{l.subtitle}</p>
    </header>
    <div className="mx-auto max-w-[1000px] space-y-9 px-4 py-5 md:py-7 lg:px-6">
      <section className="rounded-2xl border border-[var(--ha-line-strong)] bg-[radial-gradient(100%_140%_at_100%_0%,rgba(34,200,245,.14),transparent_55%),var(--ha-surface)] p-5 md:p-7">
        <h2 className="max-w-xl text-[22px] font-semibold leading-tight tracking-tight md:text-[26px]">{next ? done.length ? l.heroContinue : l.heroStart : l.heroDone}</h2>
        <p className="mt-2 max-w-xl text-[14px] leading-6 text-[var(--ha-muted)]">{next ? l.heroBody : l.heroDoneBody}</p>
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
          {next ? <Link href={`/guide/${next.slug}`} className="ha-btn-primary">{done.length ? l.resume(chapters[next.slug].title) : l.start}<ArrowRight size={15}/></Link>
            : <Link href="/course" className="ha-btn-primary">{l.toAcademy}<ArrowRight size={15}/></Link>}
          <a href="#istilah" className="text-[13px] font-semibold text-[var(--ha-cyan)] hover:underline">{l.jumpGlossary}</a>
        </div>
        <div className="mt-6">
          <div role="progressbar" aria-label={l.title} aria-valuemin={0} aria-valuemax={GUIDE.length} aria-valuenow={done.length} className="grid grid-cols-10 gap-1">
            {GUIDE.map(c => <span key={c.slug} className={"h-2 rounded-full " + (done.includes(c.slug) ? "bg-[var(--ha-bull)]" : "bg-[var(--ha-raised)]")}/>)}
          </div>
          <p className="mt-2 text-[12px] tabular-nums text-[var(--ha-muted)]">{l.progress(done.length, GUIDE.length)}</p>
        </div>
      </section>

      {days.map(day => <section key={day}>
        <h2 className="text-[18px] font-semibold tracking-tight">{l.days[day - 1].title}</h2>
        <p className="mt-0.5 text-[13px] text-[var(--ha-muted)]">{l.days[day - 1].body}</p>
        <ul className="mt-3 grid gap-2 md:grid-cols-2">
          {GUIDE.filter(c => c.day === day).map(c => {
            const Icon = ICON[c.slug], ok = done.includes(c.slug), text = chapters[c.slug];
            return <li key={c.slug}><Link href={`/guide/${c.slug}`} className={"flex h-full items-start gap-3 rounded-xl border bg-[var(--ha-surface)] p-4 transition hover:border-[var(--ha-cyan)] " + (next?.slug === c.slug ? "border-[rgba(34,200,245,.45)]" : "border-[var(--ha-line)]")}>
              <span className={"grid h-9 w-9 shrink-0 place-items-center rounded-lg " + (ok ? "bg-[var(--ha-bull)] text-[#03121c]" : "bg-[var(--ha-cyan-soft)] text-[var(--ha-cyan)]")}>{ok ? <Check size={17} strokeWidth={3}/> : <Icon size={17}/>}</span>
              <span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold leading-5">{text.title}{ok && <span className="sr-only"> ({l.done})</span>}</span><span className="mt-0.5 block text-[13px] leading-5 text-[var(--ha-muted)]">{text.short}</span></span>
              <span className="shrink-0 text-[12px] text-[var(--ha-muted)]">{l.minutes(c.minutes)}</span>
            </Link></li>;
          })}
        </ul>
      </section>)}

      <section>
        <h2 className="text-[18px] font-semibold tracking-tight">{l.routineTitle}</h2>
        <p className="mt-0.5 text-[13px] text-[var(--ha-muted)]">{l.routineBody}</p>
        <ol className="mt-3 divide-y divide-[var(--ha-line)] overflow-hidden rounded-xl border border-[var(--ha-line)] bg-[var(--ha-surface)]">
          {ROUTINE.map((href, i) => <li key={href}><Link href={href} className="flex items-center gap-3 px-4 py-3 text-[13px] leading-5 hover:bg-[var(--ha-raised)]">
            <span className="w-4 shrink-0 font-bold tabular-nums text-[var(--ha-cyan)]">{i + 1}</span><span className="min-w-0 flex-1"><b>{l.routine[i].term}.</b> <span className="text-[var(--ha-muted)]">{l.routine[i].text}</span></span><ArrowRight size={14} className="shrink-0 text-[var(--ha-muted)]"/>
          </Link></li>)}
        </ol>
      </section>

      <Glossary/>
      <p className="text-[12px] leading-5 text-[var(--ha-muted)]">{l.disclaimer}</p>
    </div>
  </main>;
}
