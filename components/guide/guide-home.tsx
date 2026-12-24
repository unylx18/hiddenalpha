"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, BellRing, BookOpen, CalendarClock, ChevronDown, GraduationCap, LayoutDashboard, Newspaper, Radar, RotateCcw, ShieldCheck, Telescope, type LucideIcon } from "lucide-react";
import { useAccount } from "@/components/account/account-context";
import { useI18n } from "@/components/i18n/provider";
import { signalMarket } from "@/lib/account/prefs";
import { GUIDE, QUICK_START, type ChapterSlug } from "@/lib/guide/chapters";
import { guideContent } from "@/lib/guide/content";
import { QuickVisual } from "./guide-visual";
import { useGuideProgress } from "./use-guide-progress";

const ICON: Record<ChapterSlug, LucideIcon> = {
  radar: Radar, sinyal: BellRing, risiko: ShieldCheck, news: Newspaper, kalender: CalendarClock, outlook: Telescope, terminal: LayoutDashboard, jurnal: BookOpen, academy: GraduationCap,
};

/** Three cards, one tap each, ending on the live signals. */
function QuickStart({ signals, onDone }: { signals: string; onDone: () => void }) {
  const { t, locale } = useI18n();
  const l = t.learn, cards = guideContent[locale].quick;
  const [step, setStep] = useState(0);
  const card = cards[step], last = step === cards.length - 1;
  return <section className="ha-panel p-5">
    <div className="flex items-center gap-1.5">
      {cards.map((c, i) => <span key={c.title} aria-hidden className={"h-1.5 flex-1 rounded-full " + (i <= step ? "bg-[var(--ha-cyan)]" : "bg-[var(--ha-raised)]")}/>)}
      <span className="ml-2 text-[12px] tabular-nums text-[var(--ha-muted)]">{l.step(step + 1, cards.length)}</span>
    </div>
    <div aria-live="polite">
      <h2 className="mt-5 text-[24px] font-semibold leading-tight tracking-tight">{card.title}</h2>
      <p className="mt-2 min-h-12 text-[15px] leading-6 text-[var(--ha-muted)]">{card.text}</p>
    </div>
    <p className="mb-2 mt-3 text-[12px] text-[var(--ha-muted)]">{l.example}</p>
    <div className="grid min-h-[210px] items-center"><QuickVisual step={step}/></div>
    <div className="mt-5">
      {last ? <Link href={signals} onClick={onDone} className="ha-btn-primary w-full justify-center py-3.5">{l.seeSignals}<ArrowRight size={16}/></Link>
        : <button type="button" onClick={() => setStep(step + 1)} className="ha-btn-primary w-full justify-center py-3.5">{l.next}<ArrowRight size={16}/></button>}
      <div className="mt-2 flex justify-center text-[13px] font-semibold text-[var(--ha-muted)]">
        {step > 0 ? <button type="button" onClick={() => setStep(step - 1)} className="px-4 py-2 hover:text-[var(--ha-ink)]"><span className="text-[13px]">{l.back}</span></button>
          : <Link href={signals} onClick={onDone} className="px-4 py-2 hover:text-[var(--ha-ink)]">{l.skip}</Link>}
      </div>
    </div>
  </section>;
}

export default function GuideHome() {
  const { t, locale } = useI18n();
  const l = t.learn, content = guideContent[locale];
  const account = useAccount();
  const { done, markDone } = useGuideProgress();
  const [replay, setReplay] = useState(false);
  const market = signalMarket(account?.onboarding.markets ?? null);
  const signals = market ? `/signals?market=${market}` : "/signals";

  return <main className="min-w-0">
    <header className="sticky top-14 z-30 hidden border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] px-6 py-3 backdrop-blur-xl lg:top-0 lg:block">
      <h1 className="text-[18px] font-semibold tracking-tight">{l.title}</h1>
      <p className="text-[12px] text-[var(--ha-muted)]">{l.subtitle}</p>
    </header>
    <div className="mx-auto max-w-[560px] space-y-7 px-4 py-4 md:py-7">
      {done.includes(QUICK_START) && !replay ? <section className="ha-panel p-5">
        <h2 className="text-[20px] font-semibold tracking-tight">{l.ready}</h2>
        <Link href={signals} className="ha-btn-primary mt-4 w-full justify-center py-3.5">{l.seeSignals}<ArrowRight size={16}/></Link>
        <div className="mt-2 flex justify-center"><button type="button" onClick={() => setReplay(true)} className="inline-flex items-center gap-2 px-4 py-2 text-[var(--ha-muted)] hover:text-[var(--ha-ink)]"><RotateCcw size={14}/><span className="text-[13px] font-semibold">{l.again}</span></button></div>
      </section> : <QuickStart signals={signals} onDone={() => markDone(QUICK_START)}/>}

      <section>
        <h2 className="text-[16px] font-semibold tracking-tight">{l.pages}</h2>
        <ul className="mt-3 grid grid-cols-3 gap-2">
          {GUIDE.map(c => {
            const Icon = ICON[c.slug];
            return <li key={c.slug}><Link href={`/guide/${c.slug}`} className="flex h-full flex-col items-center gap-2 rounded-xl border border-[var(--ha-line)] bg-[var(--ha-surface)] px-2 py-4 text-center text-[13px] font-semibold transition hover:border-[var(--ha-cyan)]">
              <Icon size={20} className="text-[var(--ha-cyan)]"/>{content.chapters[c.slug].title}
            </Link></li>;
          })}
        </ul>
      </section>

      <details className="group rounded-xl border border-[var(--ha-line)] bg-[var(--ha-surface)]">
        <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3.5 text-[14px] font-semibold [&::-webkit-details-marker]:hidden">{l.glossaryTitle}<ChevronDown size={16} className="text-[var(--ha-muted)] transition group-open:rotate-180"/></summary>
        <dl className="divide-y divide-[var(--ha-line)] border-t border-[var(--ha-line)] px-4">
          {content.glossary.map(g => <div key={g.term} className="py-2.5"><dt className="text-[14px] font-semibold">{g.term}</dt><dd className="mt-0.5 text-[13px] leading-5 text-[var(--ha-muted)]">{g.text}</dd></div>)}
        </dl>
      </details>
      <p className="text-[12px] leading-5 text-[var(--ha-muted)]">{l.disclaimer}</p>
    </div>
  </main>;
}
