/**
 * Does the Gold Grid engine work on crypto? Research, 10 Dec 2026. Pre-registered before any result was seen.
 *
 * Signal = the live gold-lab grid15 rule, unchanged, on crypto pairs:
 *   RSI(2) < 10 (> 90) with close above (below) EMA200, in the higher-timeframe trend
 *   (EMA50 > EMA200 and close > EMA50, or the mirror).
 * Grid = 1 unit at market (next open), +1 unit at −1 ATR, +2 units at −2 ATR, hard stop −3 ATR from
 * stage 1, target = average + 0.25 ATR, max 24 h. One grid per symbol at a time.
 *   grid15: 15m signal, 4h trend.   grid5: 5m signal, 1h trend.
 * Settlement on 5m candles; inside a candle the hard stop is checked before the target.
 * R = loss of the full grid (4 units) at the hard stop, the same unit gold-lab uses before its 7/3 scaling.
 *
 * Costs (Bybit linear): stage 1 taker 0.055% + 0.02% slippage; stages 2–3 maker 0.02%;
 * target maker 0.02%; hard stop / time exit taker 0.055% + 0.02% slippage. Funding ignored (≤ 24 h).
 *
 * Data: 12 Intraday pairs, signals 1 Mar → 3 Dec 2026. dev < 1 Sep 2026, holdout after.
 * Pass on dev: n ≥ 150, mean net R > +0.02, t > 2.5.  Pass on holdout: n ≥ 50, mean net R > 0, PF > 1.1.
 */
import type { K, Side } from "./crypto.ts";
import { RESEARCH_FROM, RESEARCH_TO } from "./research-intraday.ts";

export const GRID_RUN = "crypto-grid-2026-12-10";
const MAKER = 0.0002, TAKER = 0.00055, SLIP = 0.0002;
const MIN = 60_000, DAY = 86_400_000, M5 = 5 * MIN;

export type GridTrade = { rule: "grid15" | "grid5"; tf: string; symbol: string; side: Side; signal_at: string; gross_r: number; net_r: number; exit_reason: string; hold_h: number };

function ema(v: readonly number[], p: number) { const k = 2 / (p + 1), o: number[] = []; v.forEach((x, i) => o.push(i ? x * k + o[i - 1] * (1 - k) : x)); return o; }
function atrOf(b: readonly K[], p = 14) { const o: number[] = []; b.forEach((x, i) => { const tr = i ? Math.max(x.h - x.l, Math.abs(x.h - b[i - 1].c), Math.abs(x.l - b[i - 1].c)) : x.h - x.l; o.push(i < p ? (i ? (o[i - 1] * i + tr) / (i + 1) : tr) : (o[i - 1] * (p - 1) + tr) / p); }); return o; }
function rsi(v: readonly number[], p: number) { const o = new Array(v.length).fill(50); let g = 0, l = 0; for (let i = 1; i < v.length; i++) { const d = v[i] - v[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0); if (i <= p) { g += up / p; l += dn / p; } else { g = (g * (p - 1) + up) / p; l = (l * (p - 1) + dn) / p; } o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } return o; }
function firstAt(b: readonly K[], t: number) { let lo = 0, hi = b.length; while (lo < hi) { const m = (lo + hi) >>> 1; if (b[m].t < t) lo = m + 1; else hi = m; } return lo; }

/** sig: signal-timeframe bars; htf: trend bars; m5: 5m settlement bars. */
export function runCryptoGrid(rule: "grid15" | "grid5", symbol: string, sig: readonly K[], sigMs: number, htf: readonly K[], htfMs: number, m5: readonly K[]): GridTrade[] {
  const c = sig.map(x => x.c), e200 = ema(c, 200), r2 = rsi(c, 2), a = atrOf(sig);
  const hc = htf.map(x => x.c), h50 = ema(hc, 50), h200 = ema(hc, 200);
  const out: GridTrade[] = [];
  let free = 0, hj = -1;
  for (let i = 210; i < sig.length; i++) {
    const at = sig[i].t + sigMs;
    while (hj + 1 < htf.length && htf[hj + 1].t + htfMs <= at) hj++;
    if (hj < 210 || at < RESEARCH_FROM || at >= RESEARCH_TO || at < free) continue;
    const up = h50[hj] > h200[hj] && hc[hj] > h50[hj], dn = h50[hj] < h200[hj] && hc[hj] < h50[hj];
    let dir = 0;
    if (up && r2[i] < 10 && c[i] > e200[i]) dir = 1;
    else if (dn && r2[i] > 90 && c[i] < e200[i]) dir = -1;
    if (!dir) continue;
    const step = a[i];
    if (!(step > 0)) continue;
    let k = firstAt(m5, at);
    if (k >= m5.length) break;
    const e0 = m5[k].o * (1 + dir * SLIP), filledAt = m5[k].t;
    const levels = [e0, e0 - dir * step, e0 - 2 * dir * step], units = [1, 1, 2];
    const hard = e0 - 3 * dir * step, risk = 7 * step; // 1·3 + 1·2 + 2·1 steps = 7 steps at the hard stop
    let filled = 1, cost = e0, n = 1, fees = e0 * (TAKER + SLIP);
    let exit: number | null = null, reason = "", end = 0, makerExit = false;
    for (; k < m5.length; k++) {
      const b = m5[k], t = b.t + M5;
      while (filled < 3 && (dir > 0 ? b.l <= levels[filled] : b.h >= levels[filled])) { cost += levels[filled] * units[filled]; n += units[filled]; fees += levels[filled] * units[filled] * MAKER; filled++; }
      const avg = cost / n, tp = avg + dir * 0.25 * step;
      if (dir > 0 ? b.l <= hard : b.h >= hard) { exit = dir > 0 ? Math.min(b.o, hard) : Math.max(b.o, hard); reason = "stop"; end = t; break; }
      if (dir > 0 ? b.h >= tp : b.l <= tp) { exit = tp; reason = "target"; end = t; makerExit = true; break; }
      if (t - filledAt >= DAY) { exit = b.c; reason = "time"; end = t; break; }
    }
    if (exit === null) break;
    const avg = cost / n;
    const px = makerExit ? exit : exit * (1 - dir * SLIP);
    fees += px * n * (makerExit ? MAKER : TAKER);
    const gross = (dir * (px - avg) * n) / risk;
    const net = gross - fees / risk;
    out.push({ rule, tf: rule === "grid15" ? "15m" : "5m", symbol, side: dir > 0 ? "LONG" : "SHORT", signal_at: new Date(at).toISOString(),
      gross_r: Number(gross.toFixed(4)), net_r: Number(net.toFixed(4)), exit_reason: reason, hold_h: Math.round((end - filledAt) / 3_600_000) });
    free = end;
  }
  return out;
}
