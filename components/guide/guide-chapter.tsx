"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, CircleAlert, XCircle } from "lucide-react";
import { useAccount } from "@/components/account/account-context";
import { useI18n } from "@/components/i18n/provider";
import { allows, needForPath } from "@/lib/billing/tiers";
import { GUIDE, guideMeta, type GuideSlug } from "@/lib/guide/chapters";
import { guideContent, type GuideContent } from "@/lib/guide/content";
import GuideVisual from "./guide-visual";
import { useGuideProgress } from "./use-guide-progress";

function Quiz({ quiz, onCorrect }: { quiz: GuideContent["chapters"][GuideSlug]["quiz"]; onCorrect: () => void }) {
  const { t } = useI18n();
  const l = t.learn;
  const [picked, setPicked] = useState<number | null>(null);
  const right = picked === quiz.answer;
  return <section className="ha-panel p-4 md:p-5">
    <h2 className="text-[13px] font-semibold text-[var(--ha-cyan)]">{l.check}</h2>
    <p className="mt-1.5 text-[15px] font-semibold leading-6">{quiz.q}</p>
    <div className="mt-3 grid gap-2">
      {quiz.options.map((o, i) => {
        const chosen = picked === i, tone = !chosen ? "border-[var(--ha-line-strong)] hover:border-[var(--ha-cyan)]" : right ? "border-[var(--ha-bull)] bg-[var(--ha-bull-soft)]" : "border-[var(--ha-bear)] bg-[var(--ha-bear-soft)]";
        return <button key={o} type="button" aria-pressed={chosen} onClick={() => { setPicked(i); if (i === quiz.answer) onCorrect(); }}
          className={"flex items-center gap-3 rounded-xl border px-4 py-3 text-left text-[14px] leading-5 transition " + tone}>
          <span className="min-w-0 flex-1 text-[14px]">{o}</span>{chosen && (right ? <CheckCircle2 size={18} className="shrink-0 text-[var(--ha-bull)]"/> : <XCircle size={18} className="shrink-0 text-[var(--ha-bear)]"/>)}
        </button>;
      })}
    </div>
    <div aria-live="polite">{picked !== null && <p className="mt-3 text-[14px] leading-6 text-[var(--ha-muted)]"><b className={right ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]"}>{right ? l.correct : l.wrong}</b> {right ? quiz.why : l.tryAgain}</p>}</div>
  </section>;
}

export default function GuideChapter({ slug }: { slug: GuideSlug }) {
  const { t, locale } = useI18n();
  const l = t.learn;
  const account = useAccount();
  const { done, markDone } = useGuideProgress();
  const meta = guideMeta(slug), index = GUIDE.indexOf(meta), next = GUIDE[index + 1] ?? null;
  const chapters = guideContent[locale].chapters, c = chapters[slug];
  const ok = done.includes(slug);
  const locked = Boolean(account && !account.isAdmin && !allows(account.membership, needForPath(meta.page)));

  return <main className="min-w-0">
    <header className="sticky top-14 z-30 flex items-center gap-3 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] px-4 py-3 backdrop-blur-xl lg:top-0 lg:px-6">
      <Link href="/guide" aria-label={l.all} className="rounded-lg border border-[var(--ha-line-strong)] p-2 text-[var(--ha-muted)] hover:text-[var(--ha-ink)]"><ArrowLeft size={16}/></Link>
      <p className="text-[13px] text-[var(--ha-muted)]">{l.chapterOf(index + 1, GUIDE.length)} · {l.minutes(meta.minutes)}</p>
      {ok && <span className="ml-auto inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--ha-bull)]"><Check size={15}/>{l.done}</span>}
    </header>
    <article className="mx-auto max-w-[760px] space-y-7 px-4 py-6 md:py-8 lg:px-6">
      <div><h1 className="text-[26px] font-semibold leading-tight tracking-tight md:text-[32px]">{c.title}</h1><p className="mt-3 text-[15px] leading-7 text-[var(--ha-muted)]">{c.intro}</p></div>
      <GuideVisual slug={slug}/>
      {c.sections.map(section => <section key={section.title}>
        <h2 className="text-[18px] font-semibold tracking-tight">{section.title}</h2>
        <dl className="mt-2 divide-y divide-[var(--ha-line)]">
          {section.points.map(p => <div key={p.term} className="grid gap-x-5 gap-y-0.5 py-3 sm:grid-cols-[200px_minmax(0,1fr)]"><dt className="text-[14px] font-semibold leading-6">{p.term}</dt><dd className="text-[14px] leading-6 text-[var(--ha-muted)]">{p.text}</dd></div>)}
        </dl>
      </section>)}
      <p className="flex items-start gap-3 rounded-xl border border-[rgba(245,185,66,.3)] bg-[rgba(245,185,66,.07)] p-4 text-[14px] leading-6"><CircleAlert size={18} className="mt-0.5 shrink-0 text-[var(--ha-warn)]"/><span>{c.note}</span></p>
      <Quiz key={slug} quiz={c.quiz} onCorrect={() => markDone(slug)}/>
      <section className="flex flex-wrap items-center gap-4 rounded-xl border border-[var(--ha-line-strong)] p-4 md:p-5">
        <div className="min-w-[220px] flex-1"><h2 className="text-[14px] font-semibold">{l.practice}</h2><p className="mt-1 text-[14px] leading-6 text-[var(--ha-muted)]">{c.practice}</p>{locked && <p className="mt-1 text-[13px] text-[var(--ha-warn)]">{l.needsPlan}</p>}</div>
        <Link href={meta.practice} onClick={() => markDone(slug)} className="ha-btn-ghost">{l.tryIt}<ArrowRight size={15}/></Link>
      </section>
      <nav aria-label={l.title} className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ha-line)] pt-5">
        <Link href="/guide" className="py-2 text-[13px] font-semibold text-[var(--ha-muted)] hover:text-[var(--ha-ink)]">{l.all}</Link>
        <Link href={next ? `/guide/${next.slug}` : "/guide"} onClick={() => markDone(slug)} className="ha-btn-primary">{next ? l.next(chapters[next.slug].title) : l.finish}<ArrowRight size={15}/></Link>
      </nav>
    </article>
  </main>;
}
