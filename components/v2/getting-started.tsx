"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BellRing, BookOpen, Check, ChevronDown, Compass, ShieldCheck, X } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { CHECKLIST_EVENT, CHECKLIST_KEY, readChecklist, writeChecklist, type ChecklistFlags } from "@/lib/account/checklist";
import { JOURNAL_STORAGE_KEY, decodeJournalStorage } from "@/lib/trading/v2/journal";
import { JOURNAL_UPDATE_EVENT } from "@/lib/trading/v2/journal-sync";
import { useGuideProgress } from "@/components/guide/use-guide-progress";
import { GUIDE_CHECKLIST_CHAPTERS } from "@/lib/guide/chapters";
import { pushState } from "@/lib/push/client";

function journalCount(): number {
  try { return decodeJournalStorage(window.localStorage.getItem(JOURNAL_STORAGE_KEY) ?? "[]").length; } catch { return 0; }
}

/** Five activation steps on Radar. Dismiss and collapse stay on this device. */
export default function GettingStarted() {
  const { t } = useI18n();
  const s = t.start;
  const { done: chapters } = useGuideProgress();
  const [flags, setFlags] = useState<ChecklistFlags | null>(null);
  const [notify, setNotify] = useState(false);
  const [trades, setTrades] = useState(0);

  useEffect(() => {
    const load = () => setFlags(readChecklist(window.localStorage.getItem(CHECKLIST_KEY)));
    const count = () => setTrades(journalCount());
    const notes = () => {
      const desktop = typeof Notification !== "undefined" && Notification.permission === "granted";
      void pushState().then(st => setNotify(desktop || st === "on")).catch(() => setNotify(desktop));
    };
    const t0 = window.setTimeout(() => { load(); count(); notes(); }, 0);
    window.addEventListener(CHECKLIST_EVENT, load);
    window.addEventListener(JOURNAL_UPDATE_EVENT, count);
    return () => { window.clearTimeout(t0); window.removeEventListener(CHECKLIST_EVENT, load); window.removeEventListener(JOURNAL_UPDATE_EVENT, count); };
  }, []);

  if (!flags || flags.dismissed) return null;
  const steps = [
    { done: chapters.length >= GUIDE_CHECKLIST_CHAPTERS, label: s.guide(Math.min(chapters.length, GUIDE_CHECKLIST_CHAPTERS), GUIDE_CHECKLIST_CHAPTERS), href: "/guide", icon: Compass },
    { done: notify, label: s.notify, href: "/signals", icon: BellRing },
    { done: flags.signal, label: s.signal, href: "/signals", icon: Check },
    { done: flags.risk, label: s.risk, href: "/risk", icon: ShieldCheck },
    { done: trades > 0, label: s.journal, href: "/journal", icon: BookOpen },
  ];
  const done = steps.filter(x => x.done).length;
  function patch(partial: Partial<ChecklistFlags>) {
    const next = { ...flags!, ...partial };
    setFlags(next);
    writeChecklist(next);
  }

  return <section className="ha-panel p-4">
    <div className="flex items-start justify-between gap-3">
      <div>
        <h2 className="text-[14px] font-bold">{s.title}</h2>
        <p className="mt-0.5 text-[12px] text-[var(--ha-muted)]">{done === steps.length ? s.done : s.body}</p>
      </div>
      <div className="flex items-center gap-1">
        <button type="button" onClick={() => patch({ collapsed: !flags.collapsed })} className="rounded-lg border border-[var(--ha-line)] p-1.5 text-[var(--ha-muted)]" aria-expanded={!flags.collapsed} aria-label={flags.collapsed ? s.expand : s.collapse}>
          <ChevronDown size={14} className={flags.collapsed ? "" : "rotate-180"}/>
        </button>
        <button type="button" onClick={() => patch({ dismissed: true })} className="rounded-lg border border-[var(--ha-line)] p-1.5 text-[var(--ha-muted)]" aria-label={s.dismiss}><X size={14}/></button>
      </div>
    </div>
    <p className="mt-2 text-[11px] font-semibold tabular-nums text-[var(--ha-cyan)]">{s.progress(done, steps.length)}</p>
    {!flags.collapsed && <ul className="mt-3 grid gap-2 sm:grid-cols-2">
      {steps.map(step => {
        const Icon = step.icon;
        return <li key={step.label}>
          <Link href={step.href} className={"flex items-center gap-2 rounded-lg border px-3 py-2 text-[13px] " + (step.done ? "border-[var(--ha-bull-line)] text-[var(--ha-bull)]" : "border-[var(--ha-line)] text-[var(--ha-ink)] hover:border-[var(--ha-line-strong)]")}>
            <span className={"flex h-5 w-5 items-center justify-center rounded-full " + (step.done ? "bg-[var(--ha-bull)] text-[#03121c]" : "border border-[var(--ha-line-strong)]")}>
              {step.done ? <Check size={12} strokeWidth={3}/> : <Icon size={12}/>}
            </span>
            <span className={step.done ? "line-through decoration-[var(--ha-bull)]/40" : ""}>{step.label}</span>
          </Link>
        </li>;
      })}
    </ul>}
  </section>;
}
