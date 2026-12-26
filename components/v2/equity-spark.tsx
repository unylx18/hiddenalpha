"use client";

import { useId, useState, type PointerEvent } from "react";
import { useI18n } from "@/components/i18n/provider";
import { localeTag } from "@/lib/i18n/locale";
import type { JourneyResult } from "@/lib/trading/v2/stake";

const W = 300, H = 72, PAD = 4;

/** Small balance chart for the execution account. Touch or hover to read the balance on a date. */
export default function EquitySpark({ account, className = "" }: { account: Pick<JourneyResult, "start" | "curve">; className?: string }) {
  const { t, locale } = useI18n();
  const id = useId();
  const [at, setAt] = useState<number | null>(null);
  if (account.curve.length < 2) return null;

  const points = [account.start, ...account.curve.map(p => p.equity)];
  const lo = Math.min(...points), span = Math.max(...points) - lo || 1;
  const x = (i: number) => (i / (points.length - 1)) * W;
  const y = (v: number) => H - PAD - ((v - lo) / span) * (H - PAD * 2);
  const path = points.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const last = points.length - 1, shown = Math.min(at ?? last, last);
  const color = points[last] >= account.start ? "var(--ha-bull)" : "var(--ha-bear)";
  const date = shown > 0 ? new Date(account.curve[shown - 1].at).toLocaleDateString(localeTag(locale), { day: "numeric", month: "short", timeZone: "Asia/Jakarta" }) : "";

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setAt(Math.round(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * last));
  };
  return <div className={"relative h-[68px] cursor-crosshair touch-pan-y select-none " + className}
    onPointerDown={pick} onPointerMove={pick} onPointerLeave={() => setAt(null)} onPointerCancel={() => setAt(null)}>
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-full w-full" role="img" aria-label={t.signal.journeyAria}>
      <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".32"/><stop offset="1" stopColor={color} stopOpacity="0"/></linearGradient></defs>
      <path d={`${path}L${W},${H}L0,${H}Z`} fill={`url(#${id})`}/>
      <line x1="0" x2={W} y1={y(account.start)} y2={y(account.start)} stroke="var(--ha-line-strong)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke"/>
      <path d={path} fill="none" stroke={color} strokeWidth="1.75" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
    </svg>
    {at !== null && <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-[var(--ha-line-strong)]" style={{ left: `${(shown / last) * 100}%` }}/>}
    <span aria-hidden="true" className="pointer-events-none absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-4 ring-[rgba(255,255,255,.12)]"
      style={{ left: `${(shown / last) * 100}%`, top: `${(y(points[shown]) / H) * 100}%`, background: color }}/>
    {at !== null && <span className="pointer-events-none absolute -top-2 right-0 whitespace-nowrap rounded-md border border-[var(--ha-line-strong)] bg-[var(--ha-bg)] px-1.5 py-0.5 text-[11px] font-semibold tabular-nums">
      ${Math.round(points[shown]).toLocaleString("en-US")}{date && <span className="ml-1.5 font-normal text-[var(--ha-muted)]">{date}</span>}</span>}
  </div>;
}
