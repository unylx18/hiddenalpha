"use client";

import { useState, type ReactNode } from "react";
import { Medal } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { BADGES } from "@/lib/academy/modules";
import { examplePosition, type ChapterSlug } from "@/lib/guide/chapters";
import { localeTag } from "@/lib/i18n/locale";
import { guideContent, type GuideContent } from "@/lib/guide/content";

type Sample = GuideContent["sample"];
/** Sample numbers in the reader's notation: 1,5 in Indonesian and 1.5 in English. */
const signed = (v: number, tag: string, prefix = "") => (v > 0 ? "+" : v < 0 ? "-" : "") + prefix + Math.abs(v).toLocaleString(tag);

function Dot({ n }: { n: number }) {
  return <span aria-hidden className="inline-grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[var(--ha-cyan)] text-[11px] font-bold leading-none text-[#03121c]">{n}</span>;
}
/** A piece of the sample with its number next to it. */
function Mark({ n, children, className = "" }: { n: number; children: ReactNode; className?: string }) {
  return <span className={"inline-flex items-center gap-2 " + className}><Dot n={n}/>{children}</span>;
}
const chip = "rounded-full border px-2.5 py-1 text-[12px] font-semibold ";
const up = "border-[var(--ha-bull-line)] bg-[var(--ha-bull-soft)] text-[var(--ha-bull)]";
const down = "border-[var(--ha-bear-line)] bg-[var(--ha-bear-soft)] text-[var(--ha-bear)]";

function RadarTiles({ tag, tall = false }: { tag: string; tall?: boolean }) {
  const tiles = [["BTC", 1.2, "col-span-2 row-span-2", .16], ["ETH", 2.4, "col-span-2", .24], ["SOL", 4.1, "", .36], ["XRP", -1.8, "", -.2]] as const;
  return <div className="grid min-w-0 flex-1 grid-cols-4 grid-rows-2 gap-1">
    {tiles.map(([name, change, span, heat]) => <div key={name} className={"grid place-content-center rounded-md text-center " + (tall ? "min-h-[100px] " : "min-h-12 ") + span}
      style={{ background: heat > 0 ? `rgba(34,211,138,${heat})` : `rgba(255,90,102,${-heat})` }}><b className="text-[13px]">{name}</b><span className="text-[11px] tabular-nums">{signed(change, tag)}%</span></div>)}
  </div>;
}
function RadarSample({ s, tag }: { s: Sample; tag: string }) {
  return <div className="space-y-4">
    <Mark n={1}><span className={chip + up}>{s.mood}</span></Mark>
    <div className="flex items-start gap-2"><Dot n={2}/><div className="min-w-0 flex-1">
      <div className="flex justify-between text-[13px] font-medium"><span className="text-[var(--ha-bull)]">{s.up}</span><span className="text-[var(--ha-bear)]">{s.down}</span></div>
      <div className="mt-1.5 flex h-2 overflow-hidden rounded-full"><span className="w-[70%] bg-[var(--ha-bull)]"/><span className="flex-1 bg-[var(--ha-bear)]"/></div>
    </div></div>
    <div className="flex items-start gap-2"><Dot n={3}/><RadarTiles tag={tag}/></div>
  </div>;
}

/** Price path that dips to the entry, avoids the stop and reaches the target. */
function SignalSample({ s, plain = false }: { s: Sample; plain?: boolean }) {
  const lines = [{ y: 24, n: 3, text: s.target, tone: "var(--ha-bull)" }, { y: 104, n: 1, text: s.entry, tone: "var(--ha-cyan)" }, { y: 144, n: 2, text: s.stop, tone: "var(--ha-bear)" }];
  return <div>
    <div className="mb-3 flex flex-wrap items-center gap-2"><b className="text-[17px]">BTC / USDT</b><span className={"rounded px-1.5 py-0.5 text-[11px] font-bold " + up}>LONG</span></div>
    <div className="relative h-[168px]">
      <svg viewBox="0 0 400 168" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
        <rect x="0" y="24" width="400" height="80" fill="var(--ha-bull)" opacity=".08"/><rect x="0" y="104" width="400" height="40" fill="var(--ha-bear)" opacity=".1"/>
        {lines.map(l => <line key={l.n} x1="0" x2="400" y1={l.y} y2={l.y} stroke={l.tone} strokeDasharray={l.n === 1 ? undefined : "5 4"} vectorEffect="non-scaling-stroke"/>)}
        <polyline points="0,64 25,78 45,70 70,92 90,104 112,122 135,96 160,108 190,78 215,88 250,52 275,64 310,38 335,24" fill="none" stroke="var(--ha-ink)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
      </svg>
      {lines.map(l => <span key={l.n} className="absolute right-2 inline-flex min-h-6 -translate-y-1/2 items-center gap-1.5 rounded-full bg-[var(--ha-bg)] px-2 py-0.5 text-[12px] font-semibold tabular-nums" style={{ top: l.y, color: l.tone }}>{!plain && <Dot n={l.n}/>}{l.text}</span>)}
    </div>
  </div>;
}

function NewsSample({ s }: { s: Sample }) {
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Mark n={1}><span className="text-[12px] font-semibold text-[var(--ha-bear)]">HIGH IMPACT</span></Mark>
      <Mark n={2}>{["BTC", "XAUUSD", "DXY"].map(x => <span key={x} className="rounded-md bg-[var(--ha-raised)] px-2 py-1 text-[12px] text-[var(--ha-muted)]">{x}</span>)}</Mark>
    </div>
    <p className="text-[17px] font-semibold leading-snug">{s.newsTitle}</p>
    <p className="text-[12px] text-[var(--ha-muted)]">{s.newsMeta}</p>
  </div>;
}

function CalendarSample({ s }: { s: Sample }) {
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <Mark n={1}><b className="font-mono text-[16px]">{s.calTime}</b></Mark><span className="text-[14px] font-medium">🇺🇸 {s.calTitle}</span>
      <Mark n={2}><span className={"rounded-full border px-2 py-0.5 text-[11px] font-semibold " + down}>{s.high}</span></Mark>
    </div>
    <dl className="grid grid-cols-3 gap-2">
      {([[s.actual, s.calA, 3], [s.forecast, s.calF, 3], [s.previous, s.calP, 0]] as const).map(([k, v, n]) => <div key={k} className="rounded-xl bg-[var(--ha-bg)] p-3">
        <dt className="flex min-h-5 flex-wrap items-center gap-1.5 text-[12px] text-[var(--ha-muted)]">{n > 0 && <Dot n={n}/>}{k}</dt><dd className="mt-1 text-[18px] font-bold tabular-nums">{v}</dd></div>)}
    </dl>
  </div>;
}

function OutlookSample({ s }: { s: Sample }) {
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><Mark n={1}><span className={chip + down}>Bearish</span></Mark><span className="text-[13px] text-[var(--ha-muted)]">{s.horizon}</span></div>
    <p className="text-[17px] font-semibold">{s.outTitle}</p>
    <p className="flex items-start gap-2 text-[13px] leading-5"><Dot n={2}/><span>{s.outLevel}</span></p>
    <p className="flex items-start gap-2 text-[13px] leading-5"><Dot n={3}/><span>{s.outIf}</span></p>
  </div>;
}

function TerminalSample({ s, tag }: { s: Sample; tag: string }) {
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2"><Mark n={1}><b className="text-[22px] text-[var(--ha-bull)]">Bullish</b></Mark><b className="text-[22px] tabular-nums text-[var(--ha-bull)]">+42</b></div>
    <div className="flex items-start gap-2"><Dot n={2}/><div className="grid min-w-0 flex-1 grid-cols-4 gap-1.5">
      {([["15M", "-12", down], ["1H", "+42", up], ["4H", "+55", up], ["1D", "+31", up]] as const).map(([f, v, tone]) => <div key={f} className={"rounded-lg border py-1.5 text-center " + tone}><div className="text-[11px]">{f}</div><b className="text-[15px] tabular-nums">{v}</b></div>)}
    </div></div>
    <div className="flex items-start gap-2"><Dot n={3}/><div className="min-w-0 flex-1 space-y-1 text-[13px] tabular-nums">
      {([["R1", 51500, "text-[var(--ha-bear)]"], [s.price, 50200, "text-[var(--ha-cyan)]"], ["S1", 48700, "text-[var(--ha-bull)]"]] as const).map(([k, v, tone]) => <div key={k} className="flex justify-between rounded-lg bg-[var(--ha-bg)] px-3 py-1.5"><b className={tone}>{k}</b><span>{v.toLocaleString(tag)}</span></div>)}
    </div></div>
  </div>;
}

function Slider({ label, value, text, min, max, step, onChange }: { label: string; value: number; text: string; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return <label className="block"><span className="flex justify-between text-[13px]"><span className="text-[var(--ha-muted)]">{label}</span><b className="tabular-nums">{text}</b></span>
    <input type="range" min={min} max={max} step={step} value={value} aria-valuetext={text} onChange={e => onChange(Number(e.target.value))} className="mt-1.5 h-6 w-full accent-[var(--ha-cyan)]"/></label>;
}
function RiskSample({ s, tag }: { s: Sample; tag: string }) {
  const rupiah = tag.startsWith("id"), unit = rupiah ? 10_000 : 1;
  const [capital, setCapital] = useState(1000 * unit), [risk, setRisk] = useState(1), [stop, setStop] = useState(2);
  const money = (v: number) => (rupiah ? "Rp" : "$") + v.toLocaleString(tag, { maximumFractionDigits: rupiah ? 0 : 2 }), pct = (v: number) => v.toLocaleString(tag) + "%";
  const r = examplePosition(capital, risk, stop);
  return <div className="space-y-3">
    <Slider label={s.capital} value={capital} text={money(capital)} min={100 * unit} max={10000 * unit} step={100 * unit} onChange={setCapital}/>
    <Slider label={s.risk} value={risk} text={pct(risk)} min={0.5} max={5} step={0.5} onChange={setRisk}/>
    <Slider label={s.distance} value={stop} text={pct(stop)} min={0.5} max={10} step={0.5} onChange={setStop}/>
    <dl className="grid grid-cols-2 gap-2" aria-live="polite">
      <div className="rounded-xl bg-[var(--ha-bg)] p-3"><dt className="text-[12px] text-[var(--ha-muted)]">{s.maxLoss}</dt><dd className="mt-1 text-[20px] font-bold tabular-nums text-[var(--ha-bear)]">{money(r.loss)}</dd></div>
      <div className="rounded-xl bg-[var(--ha-bg)] p-3"><dt className="text-[12px] text-[var(--ha-muted)]">{s.size}</dt><dd className="mt-1 text-[20px] font-bold tabular-nums text-[var(--ha-cyan)]">{money(r.position)}</dd></div>
    </dl>
    <p className="text-[12px] text-[var(--ha-muted)]">{s.before}</p>
  </div>;
}

function JournalSample({ s, tag }: { s: Sample; tag: string }) {
  const rows = [["BTC LONG", 10, 20], ["ETH SHORT", 10, -10], ["SOL LONG", 10, -10], ["XAU LONG", 10, 15]] as const;
  const total = rows.reduce((a, r) => a + r[2], 0);
  const tone = (v: number) => v > 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]";
  return <table className="w-full text-left text-[13px] tabular-nums">
    <thead className="text-[12px] text-[var(--ha-muted)]"><tr><th className="pb-2 font-medium">{s.trade}</th><th className="pb-2 text-right font-medium">{s.riskUsd}</th><th className="pb-2 text-right font-medium">{s.result}</th><th className="pb-2 text-right font-medium">R</th></tr></thead>
    <tbody>{rows.map(([name, risk, result]) => <tr key={name} className="border-t border-[var(--ha-line)]"><td className="py-2 font-medium">{name}</td><td className="text-right">${risk}</td><td className={"text-right " + tone(result)}>{signed(result, tag, "$")}</td><td className={"text-right font-bold " + tone(result)}>{signed(result / risk, tag)}R</td></tr>)}</tbody>
    <tfoot><tr className="border-t border-[var(--ha-line-strong)] font-bold"><td className="pt-2" colSpan={2}>{s.total}</td><td className={"pt-2 text-right " + tone(total)}>{signed(total, tag, "$")}</td><td className={"pt-2 text-right " + tone(total)}>{signed(total / 10, tag)}R</td></tr></tfoot>
  </table>;
}

function AcademySample({ s }: { s: Sample }) {
  return <div><p className="mb-3 text-[13px] text-[var(--ha-muted)]">{s.badges}</p>
    <ol className="space-y-2">{BADGES.map(b => <li key={b.id} className="flex items-center gap-3 rounded-xl bg-[var(--ha-bg)] px-3 py-2 text-[13px]"><Medal size={17} className="text-[var(--ha-cyan)]"/><b>{b.name}</b><span className="ml-auto tabular-nums text-[var(--ha-muted)]">{b.at}/12</span></li>)}</ol></div>;
}

/** Capital next to the most it should lose in one trade. */
function QuickRisk({ s }: { s: Sample }) {
  return <dl className="grid min-h-[168px] grid-cols-[1fr_auto_1fr] items-center gap-3 text-center">
    <div><dt className="text-[13px] text-[var(--ha-muted)]">{s.quickRisk[0]}</dt><dd className="mt-1 text-[20px] font-bold tabular-nums">{s.quickCapital}</dd></div>
    <div aria-hidden className="rounded-full bg-[var(--ha-cyan-soft)] px-3 py-1.5 text-[15px] font-bold text-[var(--ha-cyan)]">1%</div>
    <div><dt className="text-[13px] text-[var(--ha-muted)]">{s.quickRisk[1]}</dt><dd className="mt-1 text-[20px] font-bold tabular-nums text-[var(--ha-bear)]">{s.quickLoss}</dd></div>
  </dl>;
}

/** Picture for one card of the quick start, without a legend. */
export function QuickVisual({ step }: { step: number }) {
  const { locale } = useI18n();
  const s = guideContent[locale].sample;
  return step === 0 ? <RadarTiles tag={localeTag(locale)} tall/> : step === 1 ? <SignalSample s={s} plain/> : <QuickRisk s={s}/>;
}

/** A labelled, made-up example for one chapter, with a legend for each numbered part. */
export default function GuideVisual({ slug }: { slug: ChapterSlug }) {
  const { t, locale } = useI18n();
  const c = guideContent[locale], s = c.sample, tag = localeTag(locale);
  const body: Record<ChapterSlug, ReactNode> = {
    radar: <RadarSample s={s} tag={tag}/>, sinyal: <SignalSample s={s}/>, news: <NewsSample s={s}/>, kalender: <CalendarSample s={s}/>, outlook: <OutlookSample s={s}/>,
    terminal: <TerminalSample s={s} tag={tag}/>, risiko: <RiskSample s={s} tag={tag}/>, jurnal: <JournalSample s={s} tag={tag}/>, academy: <AcademySample s={s}/>,
  };
  const marks = slug in c.marks ? c.marks[slug as keyof typeof c.marks] : null;
  return <figure className="ha-panel overflow-hidden">
    <figcaption className="border-b border-[var(--ha-line)] px-4 py-2.5 text-[12px] font-semibold text-[var(--ha-muted)]">{t.learn.example}</figcaption>
    <div className="p-4 md:p-5">{body[slug]}</div>
    {marks && <ol className="grid gap-x-6 gap-y-3 border-t border-[var(--ha-line)] p-4 sm:grid-cols-3 md:p-5">
      {marks.map((m, i) => <li key={m.term} className="flex items-start gap-2.5 text-[13px] leading-5"><span className="sr-only">{i + 1}.</span><Dot n={i + 1}/><span><b className="block">{m.term}</b><span className="text-[var(--ha-muted)]">{m.text}</span></span></li>)}
    </ol>}
  </figure>;
}
