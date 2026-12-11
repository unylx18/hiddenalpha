/**
 * Crypto scalping search, 10 Dec 2026 (run SCALP_RUN). Pre-registered before any result was seen.
 *
 * 8 entry signals × 3 signal timeframes (5m, 15m, 30m) × 30 exits = 720 combinations, on the 29-pair
 * Swing universe. Signals are read at the close of a signal bar; entry is at the next 5m open (taker + slip).
 * Higher-timeframe trend (1h for 5m, 4h for 15m/30m): EMA50 rising > 0.2% over 5 bars and close above it
 * (or the mirror).
 *   rsi2T   RSI(2) < 10 (> 90), close above (below) EMA200, with the HTF trend
 *   rsi2X   RSI(2) < 5 (> 95), no filter (pure mean reversion)
 *   bbfade  previous close outside Bollinger(20, 2.5), this close back inside → fade
 *   donch   close beyond the 20-bar high (low), with the HTF trend
 *   emapb   EMA20 > EMA50, low touches EMA20 and close above it, with the HTF trend (and mirror)
 *   wick    20-bar extreme, range > 1.5 ATR, wick ≥ 60% of range, volume > 2× avg(50) → fade
 *   sweep   low below the prior 20-bar low but close back above it → long (and mirror)
 *   insideb inside bar, next close breaks it, with the HTF trend
 * Exits: stop = k × ATR14 of the signal timeframe, k ∈ {1, 2, 3}; targets in R:
 *   single TP at 0.25, 0.5, 1, 2, 3, 4 R; or TP1 50% then stop to entry and TP2: 0.5→2, 1→2, 1→3, 1→4.
 *   Time exit after 48 signal bars. One open trade per symbol per (signal, exit).
 * Settlement on 5m candles. Inside a candle the stop is checked first (conservative). A limit TP counts as
 * filled only when price trades 0.01% beyond it (a bare touch is not a fill: queue position).
 * Costs (Bybit linear): entry taker 0.055% + 0.02% slip; TP maker 0.02%; stop/time taker 0.055% + 0.02% slip.
 * Data: signals 1 Mar → 3 Dec 2026; dev < 1 Sep 2026, holdout after.
 * Pass (720 tests, so a near-Bonferroni bar): dev n ≥ 200, mean net R > +0.03, t > 3.5;
 *   then holdout n ≥ 80, mean net R > 0, t > 1.5.
 */
import type { K } from "./crypto.ts";
import { DEV_END, RESEARCH_FROM, RESEARCH_TO } from "./research-intraday.ts";

export const SCALP_RUN = "scalp-2026-12-10";
const MAKER = 0.0002, TAKER = 0.00055, SLIP = 0.0002;
const M5 = 300_000, THRU = 0.0001;
export const SIGNALS = ["rsi2T", "rsi2X", "bbfade", "donch", "emapb", "wick", "sweep", "insideb"] as const;
type Sig = (typeof SIGNALS)[number];
type Exit = { id: string; k: number; tp1: number; tp2: number | null };
const TPS = [0.25, 0.5, 1, 2, 3, 4], SPLITS: [number, number][] = [[0.5, 2], [1, 2], [1, 3], [1, 4]];
export const EXITS: Exit[] = [1, 2, 3].flatMap(k => [
  ...TPS.map(tp => ({ id: `k${k}-tp${tp}`, k, tp1: tp, tp2: null })),
  ...SPLITS.map(([a, b]) => ({ id: `k${k}-tp${a}/${b}`, k, tp1: a, tp2: b })),
]);
export type AggRow = { signal: string; tf: string; exit: string; split: "dev" | "hold"; n: number; sum_net: number; sumsq_net: number; sum_gross: number; wins: number; hold_bars: number };

function ema(v: readonly number[], p: number) { const k = 2 / (p + 1), o: number[] = []; v.forEach((x, i) => o.push(i ? x * k + o[i - 1] * (1 - k) : x)); return o; }
function atrOf(b: readonly K[], p = 14) { const o: number[] = []; b.forEach((x, i) => { const tr = i ? Math.max(x.h - x.l, Math.abs(x.h - b[i - 1].c), Math.abs(x.l - b[i - 1].c)) : x.h - x.l; o.push(i < p ? (i ? (o[i - 1] * i + tr) / (i + 1) : tr) : (o[i - 1] * (p - 1) + tr) / p); }); return o; }
function rsi(v: readonly number[], p: number) { const o = new Array(v.length).fill(50); let g = 0, l = 0; for (let i = 1; i < v.length; i++) { const d = v[i] - v[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0); if (i <= p) { g += up / p; l += dn / p; } else { g = (g * (p - 1) + up) / p; l = (l * (p - 1) + dn) / p; } o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } return o; }
function firstAt(b: readonly K[], t: number) { let lo = 0, hi = b.length; while (lo < hi) { const m = (lo + hi) >>> 1; if (b[m].t < t) lo = m + 1; else hi = m; } return lo; }

type Ev = { at: number; s: 1 | -1; atr: number };

/** Entry events per signal, in time order. */
export function scalpEvents(sig: readonly K[], sigMs: number, htf: readonly K[], htfMs: number): Record<Sig, Ev[]> {
  const n = sig.length, c = sig.map(x => x.c), a = atrOf(sig), e200 = ema(c, 200), e20 = ema(c, 20), e50 = ema(c, 50), r2 = rsi(c, 2);
  const h50 = ema(htf.map(x => x.c), 50);
  const out = Object.fromEntries(SIGNALS.map(s => [s, [] as Ev[]])) as Record<Sig, Ev[]>;
  const up = new Array(n).fill(NaN), lo = new Array(n).fill(NaN), vAvg = new Array(n).fill(NaN);
  for (let i = 19; i < n; i++) { let s = 0, q = 0; for (let j = i - 19; j <= i; j++) { s += c[j]; q += c[j] * c[j]; } const m = s / 20, sd = Math.sqrt(Math.max(0, q / 20 - m * m)); up[i] = m + 2.5 * sd; lo[i] = m - 2.5 * sd; }
  for (let i = 50; i < n; i++) { let s = 0; for (let j = i - 50; j < i; j++) s += sig[j].v; vAvg[i] = s / 50; }
  let hj = -1;
  for (let i = 210; i < n; i++) {
    const at = sig[i].t + sigMs;
    while (hj + 1 < htf.length && htf[hj + 1].t + htfMs <= at) hj++;
    if (hj < 60 || at < RESEARCH_FROM || at >= RESEARCH_TO) continue;
    const b = sig[i], atr = a[i];
    if (!(atr > 0)) continue;
    const slope = (h50[hj] - h50[hj - 5]) / h50[hj], hc = htf[hj].c;
    const tUp = slope > 0.002 && hc > h50[hj], tDn = slope < -0.002 && hc < h50[hj];
    let hh = -Infinity, ll = Infinity;
    for (let j = i - 20; j < i; j++) { hh = Math.max(hh, sig[j].h); ll = Math.min(ll, sig[j].l); }
    const add = (k: Sig, s: 1 | -1) => out[k].push({ at, s, atr });
    if (tUp && r2[i] < 10 && c[i] > e200[i]) add("rsi2T", 1); else if (tDn && r2[i] > 90 && c[i] < e200[i]) add("rsi2T", -1);
    if (r2[i] < 5) add("rsi2X", 1); else if (r2[i] > 95) add("rsi2X", -1);
    if (c[i - 1] < lo[i - 1] && c[i] > lo[i]) add("bbfade", 1); else if (c[i - 1] > up[i - 1] && c[i] < up[i]) add("bbfade", -1);
    if (tUp && c[i] > hh) add("donch", 1); else if (tDn && c[i] < ll) add("donch", -1);
    if (tUp && e20[i] > e50[i] && b.l <= e20[i] && c[i] > e20[i]) add("emapb", 1); else if (tDn && e20[i] < e50[i] && b.h >= e20[i] && c[i] < e20[i]) add("emapb", -1);
    const rg = b.h - b.l;
    if (rg > 1.5 * atr && b.v > 2 * vAvg[i]) {
      const lw = Math.min(b.o, b.c) - b.l, uw = b.h - Math.max(b.o, b.c);
      if (b.l < ll && lw >= 0.6 * rg) add("wick", 1); else if (b.h > hh && uw >= 0.6 * rg) add("wick", -1);
    }
    if (b.l < ll && c[i] > ll) add("sweep", 1); else if (b.h > hh && c[i] < hh) add("sweep", -1);
    const p = sig[i - 1], pp = sig[i - 2];
    if (p.h <= pp.h && p.l >= pp.l) { if (tUp && c[i] > p.h) add("insideb", 1); else if (tDn && c[i] < p.l) add("insideb", -1); }
  }
  return out;
}

/** One trade, settled on 5m bars. Returns gross/net R, end time and bars held, or null without data. */
export function settle(m5: readonly K[], ev: Ev, ex: Exit, maxMs: number) {
  let j = firstAt(m5, ev.at);
  if (j >= m5.length || m5[j].t !== ev.at) return null;
  const s = ev.s, e = m5[j].o * (1 + s * SLIP), d = ex.k * ev.atr, start = m5[j].t;
  let stop = e - s * d;
  const t1 = e + s * ex.tp1 * d, t2 = ex.tp2 == null ? null : e + s * ex.tp2 * d;
  let rem = 1, gross = 0, fees = TAKER * e, hit1 = false;
  const fill = (px: number, w: number, maker: boolean) => { gross += w * s * (px - e) / d; fees += w * px * (maker ? MAKER : TAKER); rem -= w; };
  for (; j < m5.length; j++) {
    const b = m5[j], end = b.t + M5;
    const gap = s > 0 ? b.o <= stop : b.o >= stop, touch = s > 0 ? b.l <= stop : b.h >= stop;
    if (gap || touch) { fill((gap ? b.o : stop) * (1 - s * SLIP), rem, false); return { gross, net: gross - fees / d, end }; }
    const reach = (t: number) => (s > 0 ? b.h >= t * (1 + THRU) : b.l <= t * (1 - THRU));
    if (!hit1 && reach(t1)) {
      if (t2 == null) { fill(t1, rem, true); return { gross, net: gross - fees / d, end }; }
      fill(t1, 0.5, true); hit1 = true; stop = e;
      if (reach(t2)) { fill(t2, rem, true); return { gross, net: gross - fees / d, end }; }
      continue;
    }
    if (hit1 && t2 != null && reach(t2)) { fill(t2, rem, true); return { gross, net: gross - fees / d, end }; }
    if (end - start >= maxMs) { fill(b.c * (1 - s * SLIP), rem, false); return { gross, net: gross - fees / d, end }; }
  }
  return null;
}

export function runScalp(tf: string, sig: readonly K[], sigMs: number, htf: readonly K[], htfMs: number, m5: readonly K[]): AggRow[] {
  const evs = scalpEvents(sig, sigMs, htf, htfMs), rows: AggRow[] = [];
  for (const name of SIGNALS) for (const ex of EXITS) {
    const acc = { dev: { n: 0, sn: 0, sq: 0, sg: 0, w: 0, hb: 0 }, hold: { n: 0, sn: 0, sq: 0, sg: 0, w: 0, hb: 0 } };
    let free = 0;
    for (const ev of evs[name]) {
      if (ev.at < free) continue;
      const r = settle(m5, ev, ex, 48 * sigMs);
      if (!r) break;
      free = r.end;
      const a = ev.at < DEV_END ? acc.dev : acc.hold;
      a.n++; a.sn += r.net; a.sq += r.net * r.net; a.sg += r.gross; if (r.net > 0) a.w++; a.hb += (r.end - ev.at) / sigMs;
    }
    for (const split of ["dev", "hold"] as const) {
      const a = acc[split];
      if (a.n) rows.push({ signal: name, tf, exit: ex.id, split, n: a.n, sum_net: +a.sn.toFixed(4), sumsq_net: +a.sq.toFixed(4), sum_gross: +a.sg.toFixed(4), wins: a.w, hold_bars: +a.hb.toFixed(1) });
    }
  }
  return rows;
}
