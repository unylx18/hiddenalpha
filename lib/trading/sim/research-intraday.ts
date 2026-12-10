/**
 * Intraday crypto research, 10 Dec 2026. Pre-registered before any result was seen.
 *
 * Question: does an intraday rule work on 5m, 10m, 30m or 1h, where the live 15m one does not?
 * 15m is run too, as the reference.
 *
 * Rules (the same at every timeframe, no per-timeframe tuning):
 *   A  "vwap"     the live Intraday rule: daily VWAP pullback in the higher-timeframe EMA50 trend,
 *                 limit entry (placeIntradayLimit), target 2R, breakeven +1R, 50% at +1.5R, trail 2 ATR.
 *   B  "breakout" close beyond the prior 20-bar high/low in the higher-timeframe EMA50 trend,
 *                 market entry at the next open, same stop rules and exits, no fixed target.
 * Higher timeframe: 1h for 5m/10m/15m/30m, 4h for 1h.
 * Stops: intraday initial-stop profile (structure 8 bars or 1.2 ATR, 0.4%–1.2%).
 * Pending limits: 4 bars, MISSED at 0.5R, stop-before-entry cancels.
 * Management on the rule's own candle, stop before target inside a candle.
 * One position per symbol per rule. Correlation cap not applied.
 *
 * Costs (Bybit linear): maker 0.02% (limit entry, target, partial), taker 0.055% + 0.02% slippage
 * on market fills. Funding ignored (holds are hours).
 *
 * Data: 12 live Intraday pairs, signals 1 Mar → 3 Dec 2026.
 *   dev     = signal before 1 Sep 2026
 *   holdout = 1 Sep → 3 Dec 2026, looked at only for rules that pass dev.
 * Pass on dev:     n ≥ 150, mean net R > +0.05, t > 2.0.
 * Pass on holdout: n ≥ 50, mean net R > 0, profit factor (net) > 1.1.
 */
import { EXIT_PROFILES, blendedR, stepExit, type ExitProfile, type ExitState } from "../v2/exit-policy.ts";
import { INITIAL_STOP, initialStop } from "../v2/initial-stop.ts";
import { placeIntradayLimit } from "../v2/intraday-entry.ts";
import { missedPrice } from "../v2/pending-validity.ts";
import { atr, type K, type Side } from "./crypto.ts";

export const RESEARCH_RUN = "intra-2026-12-10";
export const DEV_END = Date.UTC(2026, 8, 1);
export const RESEARCH_FROM = Date.UTC(2026, 2, 1);
export const RESEARCH_TO = Date.UTC(2026, 11, 3);

const MAKER = 0.0002, TAKER = 0.00055, SLIP = 0.0002;
const DAY = 86_400_000;

export type ResearchTrade = { rule: "vwap" | "breakout"; tf: string; symbol: string; side: Side; signal_at: string; gross_r: number; net_r: number; exit_reason: string };

function ema(v: readonly number[], p: number) { const k = 2 / (p + 1), o: number[] = []; v.forEach((x, i) => o.push(i ? x * k + o[i - 1] * (1 - k) : x)); return o; }

/** Bars of `toMs` built from complete groups of `rows`. */
export function aggregate(rows: readonly K[], toMs: number): K[] {
  const out: K[] = []; let cur: K | null = null; let n = 0; const need = toMs / (rows.length > 1 ? rows[1].t - rows[0].t : toMs);
  for (const r of rows) {
    const b = Math.floor(r.t / toMs) * toMs;
    if (!cur || cur.t !== b) { if (cur && n === need) out.push(cur); cur = { ...r, t: b }; n = 1; }
    else { cur.h = Math.max(cur.h, r.h); cur.l = Math.min(cur.l, r.l); cur.c = r.c; cur.v += r.v; n++; }
  }
  if (cur && n === need) out.push(cur);
  return out;
}

export function runIntradayResearch(symbol: string, tf: string, tfMs: number, bars: readonly K[], htf: readonly K[], htfMs: number): ResearchTrade[] {
  const a = atr(bars);
  const he = ema(htf.map(x => x.c), 50);
  const base = EXIT_PROFILES["intraday-15m"];
  const profile: ExitProfile = { ...base, id: `intra-${tf}`, barMs: tfMs };
  const sp = INITIAL_STOP["intraday-15m"];
  // daily VWAP up to and including each bar
  const vwap: number[] = []; let day = -1, pv = 0, vv = 0;
  for (const x of bars) { const d = Math.floor(x.t / DAY); if (d !== day) { day = d; pv = 0; vv = 0; } pv += ((x.h + x.l + x.c) / 3) * x.v; vv += x.v; vwap.push(vv ? pv / vv : x.c); }
  let hj = -1;
  const out: ResearchTrade[] = [];
  const busyUntil: Record<string, number> = { vwap: 0, breakout: 0 };

  for (let i = 60; i < bars.length - 1; i++) {
    const close = bars[i].t + tfMs;
    while (hj + 1 < htf.length && htf[hj + 1].t + htfMs <= close) hj++;
    if (hj < 55 || close < RESEARCH_FROM || close >= RESEARCH_TO) continue;
    const slope = (he[hj] - he[hj - 5]) / he[hj];
    const k = bars[i], A = a[i];
    if (!(A > 0)) continue;
    const up = slope > 0.002 && k.c > he[hj], dn = slope < -0.002 && k.c < he[hj];
    const prior = bars.slice(Math.max(0, i - sp.structureLookback), i).map(b => ({ high: b.h, low: b.l }));

    // A: VWAP pullback, limit entry
    if (close >= busyUntil.vwap) {
      const v = vwap[i];
      const side: Side | null = up && k.l > v && k.l - v < 0.5 * A ? "LONG" : dn && k.h < v && v - k.h < 0.5 * A ? "SHORT" : null;
      if (side) {
        const p = placeIntradayLimit({ side, close: k.c, vwap: v, atr: A, priorBars: prior });
        const t = simulate(bars, a, i, side, p.entry, p.stop, p.tp, true, profile, tfMs);
        if (t) { out.push({ rule: "vwap", tf, symbol, side, signal_at: new Date(close).toISOString(), gross_r: t.gross, net_r: t.net, exit_reason: t.reason }); busyUntil.vwap = t.end; }
      }
    }
    // B: 20-bar breakout, market entry at next open
    if (close >= busyUntil.breakout) {
      let hh = -Infinity, ll = Infinity;
      for (let j = i - 20; j < i; j++) { hh = Math.max(hh, bars[j].h); ll = Math.min(ll, bars[j].l); }
      const side: Side | null = up && k.c > hh ? "LONG" : dn && k.c < ll ? "SHORT" : null;
      if (side) {
        const entry = bars[i + 1].o;
        const s = initialStop({ side, entry, atr: A, priorBars: prior, profile: sp });
        const t = simulate(bars, a, i, side, entry, s.stop, null, false, profile, tfMs);
        if (t) { out.push({ rule: "breakout", tf, symbol, side, signal_at: new Date(close).toISOString(), gross_r: t.gross, net_r: t.net, exit_reason: t.reason }); busyUntil.breakout = t.end; }
      }
    }
  }
  return out;
}

/** Returns null when a limit never fills (cancelled); `end` frees the symbol. Cancels also free at their time. */
function simulate(bars: readonly K[], a: readonly number[], i: number, side: Side, entry0: number, stop0: number, tp: number | null, limit: boolean, profile: ExitProfile, tfMs: number):
  { gross: number; net: number; reason: string; end: number } | null {
  const dir = side === "LONG" ? 1 : -1;
  let f = -1, entry = entry0;
  if (limit) {
    const miss = missedPrice(side, entry0, stop0);
    for (let j = i + 1; j < bars.length && j <= i + 4; j++) {
      const b = bars[j];
      if (b.l <= entry0 && entry0 <= b.h) { f = j; break; }
      if (side === "LONG" ? b.l <= stop0 : b.h >= stop0) return null;
      if (side === "LONG" ? b.h >= miss : b.l <= miss) return null;
    }
    if (f < 0) return null;
  } else {
    f = i + 1; entry = bars[f].o * (1 + dir * SLIP);
  }
  const dist = Math.abs(entry0 - stop0);
  const initial = entry - dir * dist;
  let st: ExitState = { side, entry, initialStop: initial, stop: initial, phase: "initial", extreme: entry, partialPrice: null, reached1R: false, filledAt: bars[f].t };
  const target = tp == null ? null : entry + (tp - entry0);
  for (let k = f; k < bars.length; k++) {
    const b = bars[k];
    const step = stepExit(st, { open: b.o, high: b.h, low: b.l, close: b.c, time: b.t, durationMs: tfMs }, a[k] ?? 0, profile, k === f && limit ? null : target);
    st = step.state;
    if (step.close) {
      const market = step.close.reason !== "target";
      const exit = market ? step.close.price * (1 - dir * SLIP) : step.close.price;
      const gross = blendedR(st, exit, profile.partialFraction);
      const exitFee = market ? TAKER : MAKER;
      const blendedExitFee = st.partialPrice != null ? 0.5 * MAKER + 0.5 * exitFee : exitFee;
      const entryFee = limit ? MAKER : TAKER;
      const net = gross - ((entryFee + blendedExitFee) * entry) / dist;
      return { gross: Number(gross.toFixed(4)), net: Number(net.toFixed(4)), reason: step.close.reason, end: b.t + tfMs };
    }
  }
  return null;
}
