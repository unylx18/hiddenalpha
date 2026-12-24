"use client";

import Link from "next/link";
import { useEffect } from "react";
import { ArrowLeft, ArrowRight, CircleAlert } from "lucide-react";
import { useAccount } from "@/components/account/account-context";
import { useI18n } from "@/components/i18n/provider";
import { allows, needForPath } from "@/lib/billing/tiers";
import type { GuideMeta } from "@/lib/guide/chapters";
import { guideContent } from "@/lib/guide/content";
import GuideVisual from "./guide-visual";
import { useGuideProgress } from "./use-guide-progress";

/** One screen for one app page: a line, an example, a caution, and the button to the real page. */
export default function GuideChapter({ chapter }: { chapter: GuideMeta }) {
  const { t, locale } = useI18n();
  const l = t.learn, c = guideContent[locale].chapters[chapter.slug];
  const account = useAccount();
  const { markDone } = useGuideProgress();
  const locked = Boolean(account && !account.isAdmin && !allows(account.membership, needForPath(chapter.page)));
  // Opening it is enough: the tip on that page has done its job.
  useEffect(() => { markDone(chapter.slug); }, [chapter.slug, markDone]);

  return <main className="min-w-0">
    <article className="mx-auto max-w-[560px] space-y-4 px-4 py-4 md:py-7">
      <div className="flex items-center gap-3">
        <Link href="/guide" aria-label={l.all} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-[var(--ha-line-strong)] text-[var(--ha-muted)] hover:text-[var(--ha-ink)]"><ArrowLeft size={16}/></Link>
        <div className="min-w-0"><h1 className="text-[22px] font-semibold leading-tight tracking-tight">{c.title}</h1><p className="mt-0.5 text-[14px] leading-5 text-[var(--ha-muted)]">{c.short}</p></div>
      </div>
      <GuideVisual slug={chapter.slug}/>
      <p className="flex items-start gap-2.5 text-[14px] leading-6"><CircleAlert size={18} className="mt-[3px] shrink-0 text-[var(--ha-warn)]"/><span>{c.note}</span></p>
      <div><Link href={chapter.page} className="ha-btn-primary w-full justify-center py-3.5">{l.open(c.title)}<ArrowRight size={16}/></Link>
        {locked && <p className="mt-2 text-center text-[13px] text-[var(--ha-warn)]">{l.needsPlan}</p>}</div>
    </article>
  </main>;
}
