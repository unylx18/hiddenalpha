/**
 * Research run "mover-2026-12-11": replicate the style seen on dynamicexecution.id/signals (scan many pairs, take the
 * strongest mover, TP = SL distance (1:1), one position at a time, 10–40 minute holds). Pre-registered 11 Dec 2026,
 * before any result was seen.
 *
 * Universe: the top 150 Bybit USDT perpetuals by 24h turnover (run swingx-2026-12-11 "universe" list: listed before
 * Nov 2024, no stablecoins or gold). Window 3 Jun 2026 → 3 Dec 2026 on 5m candles, the same six months as the site's
 * other simulations. Halves for the pass test: H1 3 Jun → 3 Sep, H2 3 Sep → 3 Dec.
 *
 * Per pair, at the close of every 5m candle (time t):
 *   ret1h  = close / close 12 candles earlier − 1,  ret24h = close / close 288 candles earlier − 1
 *   A3     ret1h ≥ 3%                                             → LONG, rank by ret1h
 *   A5     ret1h ≥ 5%                                             → LONG, rank by ret1h
 *   B      ret24h ≥ 10%, candle low ≤ EMA20(5m) < close, green   → LONG, rank by ret24h (pullback in a mover)
 *   C3     ret1h ≥ 3%                                             → SHORT (fade), rank by ret1h
 * Trade: entry at the next 5m open; risk d = 3 × ATR14(5m), clamped to 1%–5% of entry; stop and target both d away
 * (1:1); stop checked before target inside a candle; time exit at the close of the 48th candle (4 h).
 * Cost per trade in R = (2 × 0.055% taker + 2 × 0.02% slippage) × entry / d.
 * Book: one position at a time per variant; when free, the highest-ranked candidate at the next candle close is taken
 * (the same pair may be taken again). Selection runs in SQL (ha_private.mover_select).
 *
 * Pass (per variant): mean R after cost > 0 in both halves, and at least 10 trades per day. Anything else fails and
 * nothing goes live. Results are reported before and after cost.
 */
import type { K } from "./crypto.ts";

export const MOVER_RUN = "mover-2026-12-11";
export const MOVER_FROM = Date.UTC(2026, 5, 3);
export const MOVER_TO = Date.UTC(2026, 11, 3);
export const MOVER_VARIANTS = ["A3", "A5", "B", "C3"] as const;
export type MoverVariant = (typeof MOVER_VARIANTS)[number];
export type MoverCandidate = { variant: MoverVariant; t: number; score: number; r: number; cost: number; exit_t: number };

const M5 = 5 * 60_000, COST = 2 * 0.00055 + 2 * 0.0002, HOLD = 48;

function atr14(b: readonly K[]): number[] {
  const out: number[] = [];
  b.forEach((k, i) => {
    const tr = i ? Math.max(k.h - k.l, Math.abs(k.h - b[i - 1].c), Math.abs(k.l - b[i - 1].c)) : k.h - k.l;
    out.push(i < 14 ? (i ? (out[i - 1] * i + tr) / (i + 1) : tr) : (out[i - 1] * 13 + tr) / 14);
  });
  return out;
}
function ema(v: readonly number[], n: number): number[] {
  const a = 2 / (n + 1), out: number[] = [];
  v.forEach((x, i) => out.push(i ? x * a + out[i - 1] * (1 - a) : x));
  return out;
}

/** Outcome of a 1:1 trade entered at the open of candle i+1 (signal at the close of candle i). */
function settle(b: readonly K[], i: number, s: 1 | -1, atr: number) {
  const entry = b[i + 1].o, d = Math.min(0.05 * entry, Math.max(0.01 * entry, 3 * atr));
  const stop = entry - s * d, tp = entry + s * d;
  for (let j = i + 1; j < b.length && j <= i + HOLD; j++) {
    const k = b[j];
    if (s > 0 ? k.l <= stop : k.h >= stop) {
      const gap = s > 0 ? k.o < stop : k.o > stop; // opened beyond the stop: filled at the open
      return { r: gap ? (s * (k.o - entry)) / d : -1, exit_t: k.t + M5, cost: (COST * entry) / d };
    }
    if (s > 0 ? k.h >= tp : k.l <= tp) return { r: 1, exit_t: k.t + M5, cost: (COST * entry) / d };
    if (j === i + HOLD) return { r: (s * (k.c - entry)) / d, exit_t: k.t + M5, cost: (COST * entry) / d };
  }
  return null; // not finished inside the data
}

/** Candidates for one pair; m5 must start ≥ 24 h before `from`. */
export function moverCandidates(m5: readonly K[], from: number, to: number): MoverCandidate[] {
  const c = m5.map(k => k.c), atr = atr14(m5), e20 = ema(c, 20), out: MoverCandidate[] = [];
  for (let i = 288; i < m5.length - 1; i++) {
    const t = m5[i].t + M5;
    if (t < from || t >= to) continue;
    const r1 = c[i] / c[i - 12] - 1, r24 = c[i] / c[i - 288] - 1, k = m5[i];
    const add = (variant: MoverVariant, s: 1 | -1, score: number) => {
      const o = settle(m5, i, s, atr[i]);
      if (o) out.push({ variant, t, score: Number(score.toFixed(5)), r: Number(o.r.toFixed(4)), cost: Number(o.cost.toFixed(4)), exit_t: o.exit_t });
    };
    if (r1 >= 0.03) { add("A3", 1, r1); add("C3", -1, r1); }
    if (r1 >= 0.05) add("A5", 1, r1);
    if (r24 >= 0.10 && k.l <= e20[i] && e20[i] < k.c && k.c > k.o) add("B", 1, r24);
  }
  return out;
}
