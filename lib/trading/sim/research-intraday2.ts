/**
 * Intraday crypto research, round 2 (10 Dec 2026). Pre-registered before any result was seen.
 * Round 1 (research-intraday.ts) rejected VWAP pullback and a 20-bar breakout at 5m–1h.
 *
 * Costs kill small moves, so every rule here aims for larger moves per trade or maker-priced entries:
 *   orb      session breakout: range of the Asia session (00:00–07:00 UTC); first close outside it
 *            during 07:00–16:00 UTC in the 1h EMA50 trend; stop at the middle of the range
 *            (clamped 0.4%–2%), target 2R, flat at 23:59 UTC.
 *   squeeze  volatility squeeze: Bollinger(20,2) width in its lowest 10% of the last 200 bars, then a
 *            close outside the bands in the higher-timeframe EMA50 trend; stop 1.5 ATR, trail 2 ATR
 *            after +1R, 50% at +1.5R, max 48 bars.
 *   rsi2     mean reversion in trend: RSI(2) < 5 (> 95) with close above (below) EMA200 and the
 *            higher-timeframe EMA50 trend; LIMIT entry 0.25 ATR below (above) close, valid 3 bars;
 *            stop 1.5 ATR, target the 5-bar SMA at entry time (at least +0.5R), max 24 bars.
 *   volmom   volume thrust: bar range > 2 ATR and volume > 3× its 50-bar mean, closing in the top
 *            (bottom) 25% of its range, in the higher-timeframe trend; market entry next open;
 *            stop below the thrust bar's low (high), target 2R, max 24 bars.
 * Timeframes: 5m, 10m, 15m, 30m, 1h. Higher timeframe 1h (4h for 1h).
 *
 * Costs: maker 0.02% (limit entry, target), taker 0.055% + 0.02% slippage (market entry/stop/time).
 * Data: 12 Intraday pairs, signals 1 Mar → 3 Dec 2026, dev < 1 Sep, holdout after.
 * 20 rule×timeframe tests, so the bar is higher than round 1:
 *   dev: n ≥ 150, mean net R > +0.05, t > 2.5;  holdout: n ≥ 50, mean net R > 0, PF > 1.1.
 * Only dev-passing rules are opened on holdout; only holdout-passing rules may go live.
 */
import { atr, type K, type Side } from "./crypto.ts";
import { RESEARCH_FROM, RESEARCH_TO } from "./research-intraday.ts";

export const RESEARCH2_RUN = "intra2-2026-12-10";
const MAKER = 0.0002, TAKER = 0.00055, SLIP = 0.0002;
const H = 3_600_000, DAY = 86_400_000;

export type Trade2 = { rule: string; tf: string; symbol: string; side: Side; signal_at: string; gross_r: number; net_r: number; exit_reason: string };

function ema(v: readonly number[], p: number) { const k = 2 / (p + 1), o: number[] = []; v.forEach((x, i) => o.push(i ? x * k + o[i - 1] * (1 - k) : x)); return o; }
function rsi(v: readonly number[], p: number) { const o = new Array(v.length).fill(50); let g = 0, l = 0; for (let i = 1; i < v.length; i++) { const d = v[i] - v[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0); if (i <= p) { g += up / p; l += dn / p; } else { g = (g * (p - 1) + up) / p; l = (l * (p - 1) + dn) / p; } o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } return o; }

type Plan = { side: Side; entry: number; stop: number; target: number | null; limitValid: number | null; maxBars: number; trail: boolean; flatAt?: number };

/** Walks one position. Entry is either a limit (limitValid bars) or market at the next open. */
function run(bars: readonly K[], a: readonly number[], i: number, p: Plan, tfMs: number) {
  const dir = p.side === "LONG" ? 1 : -1;
  let f = -1, entry = p.entry;
  if (p.limitValid != null) {
    for (let j = i + 1; j < bars.length && j <= i + p.limitValid; j++) if (bars[j].l <= p.entry && p.entry <= bars[j].h) { f = j; break; }
    if (f < 0) return null;
  } else { f = i + 1; if (f >= bars.length) return null; entry = bars[f].o * (1 + dir * SLIP); }
  const risk = Math.abs(p.entry - p.stop);
  if (!(risk > 0)) return null;
  let stop = entry - dir * risk, best = entry, partial: number | null = null, be = false;
  const target = p.target == null ? null : entry + (p.target - p.entry);
  for (let k = f; k < bars.length; k++) {
    const b = bars[k];
    const end = b.t + tfMs;
    let exit: number | null = null, reason = "", maker = false;
    if (dir > 0 ? b.o <= stop : b.o >= stop) { exit = b.o; reason = "stop"; }
    else if (dir > 0 ? b.l <= stop : b.h >= stop) { exit = stop; reason = "stop"; }
    else if (target != null && !(k === f && p.limitValid != null) && (dir > 0 ? b.h >= target : b.l <= target)) { exit = target; reason = "target"; maker = true; }
    else if ((p.flatAt != null && end >= p.flatAt) || k - f + 1 >= p.maxBars) { exit = b.c; reason = "time"; }
    if (exit !== null) {
      if (!maker) exit = exit * (1 - dir * SLIP);
      const rOf = (px: number) => (dir * (px - entry)) / risk;
      const gross = partial != null ? 0.5 * rOf(partial) + 0.5 * rOf(exit) : rOf(exit);
      const exitFee = maker ? MAKER : TAKER;
      const fees = (p.limitValid != null ? MAKER : TAKER) + (partial != null ? 0.5 * MAKER + 0.5 * exitFee : exitFee);
      return { gross: Number(gross.toFixed(4)), net: Number((gross - (fees * entry) / risk).toFixed(4)), reason, end };
    }
    best = dir > 0 ? Math.max(best, b.h) : Math.min(best, b.l);
    const fav = (dir * (best - entry)) / risk;
    if (p.trail) {
      if (!be && fav >= 1) { be = true; const bs = entry * (1 + dir * 0.0015); stop = dir > 0 ? Math.max(stop, bs) : Math.min(stop, bs); }
      if (partial == null && fav >= 1.5) partial = entry + dir * 1.5 * risk;
      if (partial != null) { const t = best - dir * 2 * (a[k] ?? 0); stop = dir > 0 ? Math.max(stop, t) : Math.min(stop, t); }
    }
  }
  return null;
}

export function runIntradayResearch2(symbol: string, tf: string, tfMs: number, bars: readonly K[], htf: readonly K[], htfMs: number): Trade2[] {
  const n = bars.length;
  const c = bars.map(b => b.c);
  const a = atr(bars);
  const e200 = ema(c, 200), r2 = rsi(c, 2);
  const he = ema(htf.map(x => x.c), 50);
  // Bollinger width and volume mean, rolling
  const bw: number[] = new Array(n).fill(NaN), vmean: number[] = new Array(n).fill(NaN), sma5: number[] = new Array(n).fill(NaN);
  const upper: number[] = new Array(n).fill(NaN), lower: number[] = new Array(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    if (i >= 19) { let s = 0, s2 = 0; for (let j = i - 19; j <= i; j++) { s += c[j]; s2 += c[j] * c[j]; } const m = s / 20, sd = Math.sqrt(Math.max(0, s2 / 20 - m * m)); upper[i] = m + 2 * sd; lower[i] = m - 2 * sd; bw[i] = (4 * sd) / m; }
    if (i >= 49) { let s = 0; for (let j = i - 49; j <= i; j++) s += bars[j].v; vmean[i] = s / 50; }
    if (i >= 4) { let s = 0; for (let j = i - 4; j <= i; j++) s += c[j]; sma5[i] = s / 5; }
  }
  const out: Trade2[] = [];
  const free: Record<string, number> = { orb: 0, squeeze: 0, rsi2: 0, volmom: 0 };
  let hj = -1;
  for (let i = 210; i < n - 1; i++) {
    const close = bars[i].t + tfMs;
    while (hj + 1 < htf.length && htf[hj + 1].t + htfMs <= close) hj++;
    if (hj < 55 || close < RESEARCH_FROM || close >= RESEARCH_TO) continue;
    const slope = (he[hj] - he[hj - 5]) / he[hj];
    const k = bars[i], A = a[i];
    if (!(A > 0)) continue;
    const up = slope > 0.002 && k.c > he[hj], dn = slope < -0.002 && k.c < he[hj];
    const push = (rule: string, side: Side, p: Plan) => {
      const t = run(bars, a, i, p, tfMs);
      if (t) { out.push({ rule, tf, symbol, side, signal_at: new Date(close).toISOString(), gross_r: t.gross, net_r: t.net, exit_reason: t.reason }); free[rule] = t.end; }
    };

    // orb
    if (close >= free.orb && tfMs <= H) {
      const dayStart = Math.floor(bars[i].t / DAY) * DAY, mins = (close - dayStart) / 60_000;
      if (mins > 420 && mins <= 960) {
        let hi = -Infinity, lo = Infinity, firstOut = true;
        for (let j = i; j >= 0 && bars[j].t >= dayStart; j--) {
          if (bars[j].t + tfMs <= dayStart + 7 * H) { hi = Math.max(hi, bars[j].h); lo = Math.min(lo, bars[j].l); }
        }
        if (Number.isFinite(hi)) {
          for (let j = i - 1; j >= 0 && bars[j].t + tfMs > dayStart + 7 * H; j--) if (bars[j].c > hi || bars[j].c < lo) { firstOut = false; break; }
          const side: Side | null = firstOut && up && k.c > hi ? "LONG" : firstOut && dn && k.c < lo ? "SHORT" : null;
          if (side) {
            const mid = (hi + lo) / 2, dir = side === "LONG" ? 1 : -1;
            let dist = Math.abs(k.c - mid); dist = Math.min(Math.max(dist, k.c * 0.004), k.c * 0.02);
            push("orb", side, { side, entry: k.c, stop: k.c - dir * dist, target: k.c + dir * 2 * dist, limitValid: null, maxBars: 1e9, trail: false, flatAt: dayStart + DAY - 60_000 });
          }
        }
      }
    }
    // squeeze
    if (close >= free.squeeze && i >= 220 && Number.isFinite(bw[i - 1])) {
      let below = 0, cnt = 0; for (let j = i - 200; j < i; j++) if (Number.isFinite(bw[j])) { cnt++; if (bw[j] < bw[i - 1]) below++; }
      const tight = cnt > 150 && below / cnt <= 0.1;
      const side: Side | null = tight && up && k.c > upper[i] ? "LONG" : tight && dn && k.c < lower[i] ? "SHORT" : null;
      if (side) { const dir = side === "LONG" ? 1 : -1; push("squeeze", side, { side, entry: k.c, stop: k.c - dir * 1.5 * A, target: null, limitValid: null, maxBars: 48, trail: true }); }
    }
    // rsi2
    if (close >= free.rsi2) {
      const side: Side | null = up && r2[i] < 5 && k.c > e200[i] ? "LONG" : dn && r2[i] > 95 && k.c < e200[i] ? "SHORT" : null;
      if (side) {
        const dir = side === "LONG" ? 1 : -1, entry = k.c - dir * 0.25 * A, stop = entry - dir * 1.5 * A;
        const tgt = dir > 0 ? Math.max(sma5[i], entry + 0.75 * A) : Math.min(sma5[i], entry - 0.75 * A);
        push("rsi2", side, { side, entry, stop, target: tgt, limitValid: 3, maxBars: 24, trail: false });
      }
    }
    // volmom
    if (close >= free.volmom && Number.isFinite(vmean[i - 1])) {
      const rng = k.h - k.l, pos = rng > 0 ? (k.c - k.l) / rng : 0.5;
      const thrust = rng > 2 * A && k.v > 3 * vmean[i - 1];
      const side: Side | null = thrust && up && pos >= 0.75 ? "LONG" : thrust && dn && pos <= 0.25 ? "SHORT" : null;
      if (side) {
        const dir = side === "LONG" ? 1 : -1, stop = side === "LONG" ? k.l : k.h;
        const dist = Math.max(Math.abs(k.c - stop), k.c * 0.004);
        push("volmom", side, { side, entry: k.c, stop: k.c - dir * dist, target: k.c + dir * 2 * dist, limitValid: null, maxBars: 24, trail: false });
      }
    }
  }
  return out;
}
