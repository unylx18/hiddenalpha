"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { ArrowRight, CircleHelp, X } from "lucide-react";
import { useAccount } from "@/components/account/account-context";
import { useI18n } from "@/components/i18n/provider";
import { allows, needForPath } from "@/lib/billing/tiers";
import { guideForPath } from "@/lib/guide/chapters";
import { guideContent } from "@/lib/guide/content";
import { useGuideProgress } from "./use-guide-progress";

const EVENT = "ha:guide-hint";
const keyFor = (slug: string) => `hiddenalpha:guide-hint:${slug}`;
const hiddenNow = new Set<string>();
function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}
function dismissed(slug: string) {
  if (hiddenNow.has(slug)) return true;
  try { return window.localStorage.getItem(keyFor(slug)) === "1"; } catch { return false; }
}

/**
 * One line above a page the member has not learned yet. Radar already shows the
 * getting-started checklist, and experienced traders can use the help button.
 */
export function GuideHint() {
  const { t, locale } = useI18n();
  const account = useAccount();
  const { done } = useGuideProgress();
  const path = usePathname();
  const chapter = path === "/radar" ? null : guideForPath(path);
  const slug = chapter?.slug ?? "";
  const hidden = useSyncExternalStore(subscribe, () => dismissed(slug), () => true);
  if (!chapter || !account || hidden || done.includes(chapter.slug) || account.onboarding.experience === "experienced") return null;
  if (!account.isAdmin && !allows(account.membership, needForPath(path))) return null;
  function dismiss() {
    hiddenNow.add(slug);
    try { window.localStorage.setItem(keyFor(slug), "1"); } catch { /* private mode */ }
    window.dispatchEvent(new Event(EVENT));
  }
  return <aside className="flex items-center gap-2 border-b border-[rgba(34,200,245,.25)] bg-[var(--ha-cyan-soft)] pl-4 pr-2 lg:pl-6">
    <Link href={`/guide/${chapter.slug}`} className="group flex min-w-0 flex-1 items-center gap-2 py-2.5 text-[13px] leading-5">
      <span className="min-w-0"><span className="text-[var(--ha-muted)]">{t.learn.hint} </span><b className="group-hover:underline">{guideContent[locale].chapters[chapter.slug].title}</b><span className="whitespace-nowrap text-[var(--ha-muted)]"> · {t.learn.minutes(chapter.minutes)}</span></span><ArrowRight size={14} className="shrink-0 text-[var(--ha-cyan)]"/>
    </Link>
    <button type="button" onClick={dismiss} aria-label={t.learn.hideHint} className="grid h-10 w-10 shrink-0 place-items-center text-[var(--ha-muted)] hover:text-[var(--ha-ink)]"><X size={15}/></button>
  </aside>;
}

/** Top-bar help: the chapter for this page, or the whole guide. Hidden inside the guide itself. */
export function GuideHelp() {
  const { t } = useI18n();
  const path = usePathname(), chapter = guideForPath(path);
  if (path.startsWith("/guide")) return null;
  return <Link href={chapter ? `/guide/${chapter.slug}` : "/guide"} aria-label={t.learn.help} title={t.learn.help}
    className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[var(--ha-muted)] hover:bg-[var(--ha-raised)] hover:text-[var(--ha-ink)]"><CircleHelp size={19}/></Link>;
}
