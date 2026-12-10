/**
 * Trend Harian exit research, 10 Dec 2026. Pre-registered before any result was seen.
 *
 * Question (from the owner): the live exit waits for a daily close through the 10-day channel and
 * otherwise only moves the stop to breakeven, so trades sit for days and often end near breakeven.
 * Does a stop that steps with the trend every day do better?
 *
 * Entries are the live trend-d1 rule for every variant: daily close beyond the prior 20-day high/low,
 * entry at the 00:00 UTC 1h open, initial stop from the trend initial-stop profile.
 * One position per symbol per variant. Side cap and correlation cap not applied.
 *
 * Exit variants (stops checked on 1h candles; a gap through the stop fills at the open):
 *   live      breakeven (+0.15%) after +1R; exit at the daily close beyond the 10-day channel.
 *   ch10      stop order at the prior 10-day low (long) / high (short), moved each day, only tighter.
 *   ch5       same with the 5-day channel.
 *   atr3      chandelier: best price since entry − 3 × daily ATR14, moved each day, only tighter.
 *   atr2      same with 2 × ATR.
 * Every stepping variant also arms breakeven after +1R.
 *
 * Costs: taker 0.055% + 0.02% slippage on entry and on every exit, funding 0.01% per 8h held
 * (paid by longs, received by shorts).
 *
 * Universe: the 29 live trend pairs. Signals 1 Jan 2021 → 3 Dec 2026.
 *   dev     = signal before 1 Jan 2025
 *   holdout = 1 Jan 2025 → 3 Dec 2026, looked at only for a variant that passes dev.
 * A variant replaces "live" only if, on dev, its mean net R beats live by ≥ 0.03R with a higher total,
 * and on holdout its mean net R is > 0 and above live's.
 */
import { INITIAL_STOP, initialStop } from "../v2/initial-stop.ts";
import { atr, type K, type Side } from "./crypto.ts";

export const TREND_RUN = "trend-exit-2026-12-10";
export const TREND_FROM = Date.UTC(2021, 0, 1);
export const TREND_TO = Date.UTC(2026, 11, 3);
export const TREND_DEV_END = Date.UTC(2025, 0, 1);
export const TREND_VARIANTS = ["live", "ch10", "ch5", "atr3", "atr2"] as const;
type Variant = (typeof TREND_VARIANTS)[number];

const H = 3_600_000, DAY = 86_400_000;
const COST = 0.00055 + 0.0002, FUND_8H = 0.0001, BE_FEE = 0.0015;

export type TrendTrade = { rule: Variant; tf: "1d"; symbol: string; side: Side; signal_at: string; gross_r: number; net_r: number; exit_reason: string; hold_h: number };

function channel(d: readonly K[], i: number, look: number) {
  let hh = -Infinity, ll = Infinity;
  for (let j = Math.max(0, i - look); j < i; j++) { hh = Math.max(hh, d[j].h); ll = Math.min(ll, d[j].l); }
  return { hh, ll };
}
function firstAt(bars: readonly K[], time: number) {
  let lo = 0, hi = bars.length;
  while (lo < hi) { const m = (lo + hi) >>> 1; if (bars[m].t < time) lo = m + 1; else hi = m; }
  return lo;
}

export function runTrendExitResearch(symbol: string, d: readonly K[], h1: readonly K[]): TrendTrade[] {
  const ad = atr(d);
  const out: TrendTrade[] = [];
  for (const v of TREND_VARIANTS) {
    let free = 0;
    for (let i = 21; i < d.length; i++) {
      const dayClose = d[i].t + DAY;
      if (dayClose < TREND_FROM || dayClose >= TREND_TO || dayClose < free) continue;
      const { hh, ll } = channel(d, i, 20), c = d[i].c;
      const side: Side | null = c > hh ? "LONG" : c < ll ? "SHORT" : null;
      if (!side) continue;
      let k = firstAt(h1, dayClose);
      if (k >= h1.length || h1[k].t !== dayClose) continue;
      const dir = side === "LONG" ? 1 : -1;
      const entry = h1[k].o * (1 + dir * 0.0002);
      const sp = INITIAL_STOP["trend-d1"];
      const risk = initialStop({ side, entry, atr: ad[i], priorBars: d.slice(Math.max(0, i - sp.structureLookback), i).map(b => ({ high: b.h, low: b.l })), profile: sp }).distance;
      let stop = entry - dir * risk, best = entry, be = false;
      let exit: number | null = null, reason = "", end = 0;
      for (; k < h1.length; k++) {
        const b = h1[k];
        // stop on the book for this hour
        if (dir > 0 ? b.o <= stop : b.o >= stop) { exit = b.o; reason = be ? "trail" : "stop"; end = b.t + H; break; }
        if (dir > 0 ? b.l <= stop : b.h >= stop) { exit = stop; reason = be ? "trail" : "stop"; end = b.t + H; break; }
        best = dir > 0 ? Math.max(best, b.h) : Math.min(best, b.l);
        if (!be && dir * (best - entry) >= risk) { be = true; const bes = entry * (1 + dir * BE_FEE); stop = dir > 0 ? Math.max(stop, bes) : Math.min(stop, bes); }
        const hourEnd = b.t + H;
        if (hourEnd % DAY === 0) {
          const di = firstAt(d, hourEnd - DAY);
          if (di < d.length && d[di].t + DAY === hourEnd) {
            if (v === "live") {
              if (di >= 10) { const ch = channel(d, di, 10); if (dir > 0 ? d[di].c < ch.ll : d[di].c > ch.hh) { exit = b.c * (1 - dir * 0.0002); reason = "channel"; end = hourEnd; break; } }
            } else {
              let level: number;
              if (v === "ch10" || v === "ch5") { const ch = channel(d, di + 1, v === "ch10" ? 10 : 5); level = dir > 0 ? ch.ll : ch.hh; }
              else level = best - dir * (v === "atr3" ? 3 : 2) * ad[di];
              stop = dir > 0 ? Math.max(stop, level) : Math.min(stop, level);
            }
          }
        }
      }
      if (exit === null) break; // still open at data end; later signals for this symbol are not reachable either
      if (reason !== "channel") exit = exit * (1 - dir * 0.0002);
      const held = end - dayClose;
      const gross = (dir * (exit - entry)) / risk;
      const net = gross - (2 * COST * entry) / risk - (dir * FUND_8H * Math.floor(held / (8 * H)) * entry) / risk;
      out.push({ rule: v, tf: "1d", symbol, side, signal_at: new Date(dayClose).toISOString(), gross_r: Number(gross.toFixed(4)), net_r: Number(net.toFixed(4)), exit_reason: reason, hold_h: Math.round(held / H) });
      free = end;
    }
  }
  return out;
}
