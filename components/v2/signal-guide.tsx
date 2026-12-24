"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";

const KEY = "hiddenalpha:signal-guide";
const GUIDE_EVENT = "ha:signal-guide";
function subscribeGuide(cb: () => void) {
  window.addEventListener(GUIDE_EVENT, cb);
  return () => window.removeEventListener(GUIDE_EVENT, cb);
}
function guideOpen() {
  try { return window.localStorage.getItem(KEY) !== "1"; } catch { return true; }
}

/** A labeled example of entry, stop, target, and risk ratio. Not a live signal. */
export default function SignalGuide({ open }: { open: boolean }) {
  const { t } = useI18n();
  const g = t.guide;
  const visible = useSyncExternalStore(subscribeGuide, guideOpen, () => false);
  if (!open || !visible) return null;
  function dismiss() {
    try { window.localStorage.setItem(KEY, "1"); } catch { /* ignore */ }
    window.dispatchEvent(new Event(GUIDE_EVENT));
  }
  const cells = [
    [g.entry, g.sampleEntry, g.entryBody],
    [g.stop, g.sampleStop, g.stopBody],
    [g.target, g.sampleTarget, g.targetBody],
    [g.rr, g.sampleRr, g.rrBody],
  ] as const;
  return <section className="ha-panel p-4 md:p-5">
    <div className="flex items-start justify-between gap-3">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--ha-cyan)]">{g.example}</p>
        <h2 className="mt-1 text-[16px] font-bold">{g.title}</h2>
        <p className="mt-1 max-w-xl text-[12px] leading-5 text-[var(--ha-muted)]">{g.body}</p>
      </div>
      <button type="button" onClick={dismiss} aria-label={g.dismiss} className="rounded-lg border border-[var(--ha-line)] p-2 text-[var(--ha-muted)]"><X size={14}/></button>
    </div>
    <div className="mt-4 flex flex-wrap items-center gap-2">
      <b className="text-[18px]">{g.samplePair}</b>
      <span className="rounded bg-[var(--ha-bull-soft)] px-1.5 py-0.5 text-[11px] font-bold text-[var(--ha-bull)]">{g.sampleSide}</span>
      <span className="text-[12px] text-[var(--ha-muted)]">{g.pairBody}</span>
    </div>
    <dl className="mt-4 grid gap-2 sm:grid-cols-2">
      {cells.map(([label, value, body]) => <div key={label} className="rounded-xl border border-[var(--ha-line)] px-3 py-2.5">
        <dt className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ha-faint)]">{label}</dt>
        <dd className="text-[16px] font-bold tabular-nums">{value}</dd>
        <p className="mt-1 text-[12px] leading-5 text-[var(--ha-muted)]">{body}</p>
      </div>)}
    </dl>
    <div className="mt-4 flex flex-wrap gap-2">
      <button type="button" onClick={dismiss} className="ha-btn-primary px-4 py-2">{g.cta}</button>
      <Link href="/course" className="ha-btn-ghost px-4 py-2">{g.course}</Link>
    </div>
  </section>;
}
