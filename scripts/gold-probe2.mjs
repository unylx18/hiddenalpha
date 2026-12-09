// Probe 2 (exploratory, Dec 9 2026): (a) the other AI's V12 M5 NY two-bar rejection ported onto Bybit XAUUSDT,
// (b) averaging-down grid on the M15 pullback signal. XAUUSDT 2026-03-09 .. now. Costs as research-gold (GROSS=1 removes).
import { simulate, stats } from "./research-gold.mjs";
import { readFileSync } from "node:fs";
const from = Date.UTC(2026, 2, 9, 3), to = Date.now(), MIN = 60000;
const GROSS = process.env.GROSS === "1", B = process.env.BROKER === "1", TAKER = GROSS ? 0 : B ? 0.00005 : 0.00055, MAKER = GROSS ? 0 : B ? 0.00005 : 0.0002;
const T = (tR, maxBars) => ({ kind: "target", tR, maxBars });
// (a) V12 port as a custom family via simulate opts
const ema20up = (b, i) => b.c[i] > b.ema20[i] && b.ema20[i] > b.ema50[i] && b.ema20[i] > b.ema20[i - 3];
const ema20dn = (b, i) => b.c[i] < b.ema20[i] && b.ema20[i] < b.ema50[i] && b.ema20[i] < b.ema20[i - 3];
import * as R from "./research-gold.mjs";
const v12 = (b, i, p, ctx) => {
  if (i < 60) return null;
  const at = b.t[i] + b.ms, m = (at % 86400000) / MIN, d = new Date(b.t[i]).getUTCDay();
  if (m < 780 || m >= 1080 || d === 0 || d === 6) return null;
  const h1 = ctx.h1, h4 = ctx.h4, j = ctx.i1(at), k = ctx.i4(at);
  if (j < 60 || k < 60) return null;
  const body = (b.c[i] - b.o[i]) / b.atr[i];
  const L = ema20up(h4, k) && ema20up(h1, j) && b.c[i - 1] < b.ema20[i - 1] && b.c[i] > b.ema20[i] && b.c[i] > b.h[i - 1] && body > 0.35;
  const S = ema20dn(h4, k) && ema20dn(h1, j) && b.c[i - 1] > b.ema20[i - 1] && b.c[i] < b.ema20[i] && b.c[i] < b.l[i - 1] && body < -0.35;
  if (L === S) return null;
  return { dir: L ? 1 : -1, type: "market", stopDist: Math.max(2.5 * b.atr[i], 0.75 * h1.atr[j]), exit: T(p.tR, 48) };
};
for (const tR of [3, 1.5, 1, 0.5]) {
  const v = { id: "V12", tf: 5, htf: 60, fam: "pullback", p: { tR } };
  const tr = R.simulateCustom(v, "XAUUSDT", from, to, v12, { tR });
  const s = stats(tr); console.log(`V12-port tR=${tR} n=${s.n} perDay=${(s.perWeek / 7).toFixed(2)} WR=${s.wr}% avgR=${s.avg} PF=${s.pf} t=${s.t} maxDD=${s.maxDD}R`);
}
// (b) averaging down on M15 pullback signals: entry 1u, add 1u at -1 step, add 2u at -2 steps, hard stop at -3 steps;
// TP when price is back to (average entry + tp*step). step = 1 ATR(15m). Result in units of the worst-case loss.
const d = JSON.parse(readFileSync("data/XAUUSDT_1m.json", "utf8"));
const sig = R.simulate({ id: "s", tf: 15, htf: 240, fam: "pullback", p: { rsiLo: 10, k: 0, stopAtr: 1, valid: 1, exit: T(100, 1) } }, "XAUUSDT", from, to, { signalsOnly: true });
for (const tpStep of [0.25, 0.5]) {
  let n = 0, wins = 0, sum = 0, worst = 0, eq = 0, peak = 0, dd = 0;
  for (const s of sig) {
    const step = s.stopDist, dir = s.dir; let j = d.findIndex(r => r[0] >= s.t); if (j < 0) continue;
    const e0 = d[j][1]; const lv = [e0, e0 - dir * step, e0 - dir * 2 * step], u = [1, 1, 2]; let filled = 1, cost = e0, units = 1, res = null;
    const stop = e0 - dir * 3 * step, maxLoss = (1 * 3 + 1 * 2 + 2 * 1) * step; // units*distance to stop
    for (let k = j; k < d.length && k < j + 24 * 60; k++) {
      const [, , h, l, c] = d[k];
      while (filled < 3 && (dir > 0 ? l <= lv[filled] : h >= lv[filled])) { cost += lv[filled] * u[filled]; units += u[filled]; filled++; }
      const avg = cost / units, tp = avg + dir * tpStep * step;
      if (dir > 0 ? l <= stop : h >= stop) { res = (dir * (stop - avg) * units) - TAKER * stop * units; break; }
      if (dir > 0 ? h >= tp : l <= tp) { res = dir * (tp - avg) * units - MAKER * tp * units; break; }
      if (k === j + 24 * 60 - 1) res = dir * (c - avg) * units - TAKER * c * units;
    }
    if (res == null) continue;
    res -= TAKER * e0; const r = res / maxLoss; n++; if (r > 0) wins++; sum += r; worst = Math.min(worst, r); eq += r; peak = Math.max(peak, eq); dd = Math.max(dd, peak - eq);
  }
  console.log(`AVG-DOWN M15 tp=${tpStep}step n=${n} perDay=${(n / ((to - from) / 86400000)).toFixed(1)} WR=${(wins / n * 100).toFixed(0)}% avg=${(sum / n).toFixed(3)} (unit=worst-case loss) total=${sum.toFixed(1)} worst=${worst.toFixed(2)} maxDD=${dd.toFixed(1)}`);
}
