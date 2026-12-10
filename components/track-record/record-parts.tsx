import { formatR } from "@/lib/trading/v2/closed-trade";
import { summarize, type ClosedSignal } from "@/lib/track-record";
import { JOURNEY, formatUsd, journey } from "@/lib/trading/v2/stake";
import { formatJourneyCapital } from "@/lib/i18n/capital";
import type { Dictionary } from "@/lib/i18n/dictionary";
import type { Locale } from "@/lib/i18n/locale";
import { formatWhenLong } from "@/lib/i18n/trade-copy";

/** Marks a backtest row or chart so it can never be read as a live result. */
export function SimBadge() {
  return <span className="mr-1.5 inline-block rounded border border-[#f5b544] px-1 py-px align-middle text-[9px] font-bold uppercase tracking-wider text-[#f5b544]">Simulasi</span>;
}

const px = (v: number | null) => {
  if (v === null || v === undefined) return "—";
  const n = Number(v);
  const d = n >= 1000 ? 1 : n >= 10 ? 2 : n >= 1 ? 4 : 6;
  return n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
};
export type Usd = (r: ClosedSignal) => number;
const money = (v: number, locale: Locale) => formatJourneyCapital(locale, v);
export const journeyOf = (rows: ClosedSignal[]) => journey(rows.map(r => ({ id: r.id, resultR: r.result_r === null ? null : Number(r.result_r), filledAt: r.filled_at ?? r.signal_at, closedAt: r.closed_at })));

export function EquityCurve({ rows, t, locale, id = "trc", sim = false }: { rows: ClosedSignal[]; t: Dictionary; locale: Locale; id?: string; sim?: boolean }) {
  const j = journeyOf(rows);
  const all = [JOURNEY.start, ...j.curve.map(c => c.equity)];
  // Long histories (the simulation has thousands of closes) are drawn from at most ~400 points.
  const step = Math.max(1, Math.ceil(all.length / 400));
  const pts = all.filter((_, i) => i % step === 0 || i === all.length - 1);
  if (pts.length < 3) return null;
  const w = 800, h = 160, min = Math.min(JOURNEY.start, ...pts), max = Math.max(JOURNEY.start, ...pts), span = max - min || 1;
  const x = (i: number) => (i / (pts.length - 1)) * w;
  const y = (v: number) => h - ((v - min) / span) * h;
  const d = pts.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const last = j.pnl;
  return <figure className={"ha-panel p-5" + (sim ? " border-dashed border-[var(--ha-amber,#f5b544)]" : "")}>
    <figcaption className="mb-3 flex items-center justify-between text-[12px] text-[var(--ha-muted)]">
      <span>{sim && <SimBadge/>}{t.capital.journeyBalance(money(JOURNEY.start, locale), money(j.equity, locale)).split(money(j.equity, locale))[0]}<b className="text-[var(--ha-ink)]">{money(j.equity, locale)}</b></span>
      <span className={"text-[15px] font-bold tabular-nums " + (last > 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-ink)]")}>{formatUsd(last)} ({j.pct >= 0 ? "+" : ""}{j.pct.toLocaleString(locale === "id" ? "id-ID" : "en-US", { maximumFractionDigits: 2 })}%)</span>
    </figcaption>
    <svg viewBox={`0 0 ${w} ${h}`} className="h-40 w-full" preserveAspectRatio="none" role="img" aria-label={t.capital.curveAria(formatUsd(last))}>
      <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--ha-bull)" stopOpacity=".35"/><stop offset="1" stopColor="var(--ha-bull)" stopOpacity="0"/></linearGradient></defs>
      <line x1="0" x2={w} y1={y(JOURNEY.start)} y2={y(JOURNEY.start)} stroke="var(--ha-line-strong)" strokeDasharray="4 4"/>
      {last > 0 && <path d={`${d} L${w},${y(JOURNEY.start)} L0,${y(JOURNEY.start)} Z`} fill={`url(#${id})`}/>}
      <path d={d} fill="none" stroke={last >= 0 ? "var(--ha-bull)" : "var(--ha-muted)"} strokeWidth="2.5" vectorEffect="non-scaling-stroke"/>
    </svg>
  </figure>;
}

export function SignalTable({ rows: all, usd, t, locale, sim = false, limit, backtestIds }: { rows: ClosedSignal[]; usd: Usd; t: Dictionary; locale: Locale; sim?: boolean; limit?: number; backtestIds?: ReadonlySet<string> }) {
  const when = (iso: string | null) => formatWhenLong(iso, locale);
  const rows = limit ? all.slice(0, limit) : all;
  return <>
  <ul className="ha-panel mt-5 divide-y divide-[var(--ha-line)] md:hidden">
    {rows.length === 0 && <li className="px-4 py-8 text-center text-[13px] text-[var(--ha-muted)]">{t.track.noneYet}</li>}
    {rows.map(r => {
      const v = usd(r), win = v > 0;
      return <li key={r.id} className={"flex items-center gap-3 px-4 py-3 " + (win ? "bg-[linear-gradient(90deg,rgba(31,196,127,.14),transparent_75%)] shadow-[inset_3px_0_0_var(--ha-bull)]" : "opacity-75")}>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">{(sim || backtestIds?.has(r.id)) && <SimBadge/>}<b>{r.symbol.replace("USDT", "")}</b>
            <span className={"rounded px-1.5 py-0.5 text-[10px] font-bold " + (r.side === "LONG" ? "bg-[var(--ha-bull-soft)] text-[var(--ha-bull)]" : "bg-[var(--ha-bear-soft)] text-[var(--ha-bear)]")}>{r.side}</span></div>
          <div className="mt-0.5 text-[11px] text-[var(--ha-faint)]">{when(r.signal_at)} → {when(r.closed_at)}</div>
          <div className="text-[11px] tabular-nums text-[var(--ha-faint)]">{t.signal.entry} {px(r.entry)} · {t.signal.exitInline(px(r.exit_price))}</div>
        </div>
        <span className="text-right">
          {win ? <span className="block text-[17px] font-bold tabular-nums text-[var(--ha-bull)] [text-shadow:0_0_14px_rgba(31,196,127,.45)]">{formatUsd(v)}</span>
            : <span className="block text-[13px] tabular-nums text-[var(--ha-bear)]">{formatUsd(v)}</span>}
          <span className={"block text-[11px] tabular-nums " + (win ? "text-[var(--ha-bull)]" : "text-[var(--ha-faint)]")}>{formatR(r.result_r === null ? null : Number(r.result_r))}</span>
        </span>
      </li>;
    })}
  </ul>
  <div className="ha-panel mt-5 hidden overflow-x-auto md:block">
    <table className="w-full min-w-[860px] text-left text-[13px]">
      <thead className="border-b border-[var(--ha-line)] text-[11px] uppercase tracking-wider text-[var(--ha-faint)]">
        <tr>{t.track.headers.map(h => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr>
      </thead>
      <tbody>
        {rows.length === 0 && <tr><td colSpan={9} className="px-4 py-8 text-center text-[var(--ha-muted)]">{t.track.noneYet}</td></tr>}
        {rows.map(r => {
          const v = usd(r), win = v > 0;
          return <tr key={r.id} className={"border-b border-[var(--ha-line)] last:border-b-0 " + (win ? "bg-[linear-gradient(90deg,rgba(31,196,127,.13),transparent_70%)] shadow-[inset_3px_0_0_var(--ha-bull)]" : "text-[var(--ha-muted)]")}>
            <td className="whitespace-nowrap px-4 py-3 text-[var(--ha-muted)]">{when(r.signal_at)}</td>
            <td className="px-4 py-3 font-semibold">{(sim || backtestIds?.has(r.id)) && <SimBadge/>}{r.symbol.replace("USDT", "")}<span className="font-normal text-[var(--ha-faint)]">/USDT</span></td>
            <td className={"px-4 py-3 font-bold " + (win ? "" : "opacity-70 ") + (r.side === "LONG" ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{r.side}</td>
            <td className="px-4 py-3 tabular-nums">{px(r.entry)}</td>
            <td className="px-4 py-3 tabular-nums">{px(r.stop)}</td>
            <td className="px-4 py-3 tabular-nums">{r.take_profit === null ? <span className="text-[var(--ha-cyan)]">{t.signal.trailing}</span> : px(r.take_profit)}</td>
            <td className="px-4 py-3 tabular-nums">{px(r.exit_price)}</td>
            <td className="whitespace-nowrap px-4 py-3 text-[var(--ha-muted)]">{when(r.closed_at)}</td>
            <td className="whitespace-nowrap px-4 py-3">{win
              ? <span className="text-[16px] font-bold tabular-nums text-[var(--ha-bull)] [text-shadow:0_0_14px_rgba(31,196,127,.45)]">{formatUsd(v)}</span>
              : <span className="tabular-nums text-[var(--ha-bear)] opacity-70">{formatUsd(v)}</span>}
              <span className={"block text-[11px] tabular-nums " + (win ? "text-[var(--ha-bull)]" : "text-[var(--ha-faint)]")}>{formatR(r.result_r === null ? null : Number(r.result_r))}</span>
            </td>
          </tr>;
        })}
      </tbody>
    </table>
  </div>
  {limit && all.length > limit ? <p className="mt-2 text-[11px] text-[var(--ha-faint)]">{t.sim.shownOf(limit, all.length)}</p> : null}
  </>;
}

export function Stats({ rows, usd, t }: { rows: ClosedSignal[]; usd: Usd; t: Dictionary }) {
  const s = summarize(rows);
  const total = rows.reduce((a, r) => a + usd(r), 0);
  const best = rows.reduce((b, r) => Math.max(b, usd(r)), 0);
  return <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
    {[
      [t.track.closedSignals, String(s.closed), false],
      [t.track.winRate, s.winRate === null ? "—" : `${Math.round(s.winRate * 100)}%`, false],
      [t.track.totalResult, s.closed ? formatUsd(total) : "—", total > 0],
      [t.track.bestProfit, best > 0 ? formatUsd(best) : "—", best > 0],
    ].map(([k, v, good]) => <div key={String(k)} className="ha-panel p-4">
      <div className="text-[11px] uppercase tracking-wider text-[var(--ha-faint)]">{k}</div>
      <div className={"mt-1 text-[24px] font-bold tabular-nums " + (good ? "text-[var(--ha-bull)]" : "")}>{v}</div>
    </div>)}
  </div>;
}

