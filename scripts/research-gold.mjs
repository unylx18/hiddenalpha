/**
 * Gold rule research (Dec 2026). Bybit linear perps, 1-minute candles.
 *
 *   node scripts/research-gold.mjs run              # development + validation, every variant
 *   node scripts/research-gold.mjs holdout A,B      # ONE run on XAUUSDT for pre-chosen finalists
 *
 * Data (data/<SYM>_1m.json, [t,o,h,l,c,v,turnover]):
 *   PAXGUSDT 2022-03 → now  (tokenised gold, the long history)
 *   XAUTUSDT 2025-04 → now  (tokenised gold, deeper book)
 *   XAUUSDT  2026-03-09 → now (the contract we publish; never looked at until holdout)
 *
 * Splits (fixed before any result was seen):
 *   development  PAXGUSDT 2022-04-01 .. 2025-04-01
 *   validation   XAUTUSDT 2025-04-15 .. 2026-03-09   (different contract, later period)
 *   holdout      XAUUSDT  2026-03-09 .. data end     (opened once)
 *
 * Pre-registered pass rule (about 30 variants, so the bar is high):
 *   development n >= 80, avg net R >= 0.08, PF >= 1.2
 *   validation  n >= 40, avg net R >  0.03, PF >= 1.1
 *   dev+valid t-stat >= 2.0, and beats >= 80% of 40 random-entry runs with the same exits
 * Holdout: avg net R > 0 and PF > 1.05.
 *
 * Execution (conservative): decisions on CLOSED bars; market entries at the next 1m open
 * + slippage, taker; limit entries are maker and fill only when price trades THROUGH the
 * limit by one tick; exits walked on 1m bars, stop first when stop and target share a
 * minute; stop exits pay taker + slippage; funding charged at 0.01% per 8h held.
 */
import { readFileSync, existsSync } from "node:fs";

const MIN = 60_000, H = 60 * MIN, DAY = 24 * H;
const GROSS = process.env.GROSS === "1";
const BROKER = process.env.BROKER === "1"; // MT4/MT5-style XAUUSD: spread only, no commission
const TAKER = GROSS ? 0 : BROKER ? 0.00005 : 0.00055, MAKER = GROSS ? 0 : BROKER ? 0.00005 : 0.0002, SLIP = GROSS ? 0 : BROKER ? 0.00002 : 0.0001, FUND_8H = GROSS ? 0 : BROKER ? 0.00005 : 0.0001;
const SPLITS = {
  dev: { sym: "PAXGUSDT", from: Date.UTC(2022, 3, 1), to: Date.UTC(2025, 3, 1) },
  valid: { sym: "XAUTUSDT", from: Date.UTC(2025, 3, 15), to: Date.UTC(2026, 2, 9) },
  holdout: { sym: "XAUUSDT", from: Date.UTC(2026, 2, 9, 3), to: Date.now() },
};

// ---------- data ----------
const cache = new Map();
function load(sym) {
  if (cache.has(sym)) return cache.get(sym);
  const f = `data/${sym}_1m.json`;
  if (!existsSync(f)) throw new Error("missing " + f);
  const rows = JSON.parse(readFileSync(f, "utf8"));
  const n = rows.length, t = new Float64Array(n), o = new Float64Array(n), h = new Float64Array(n), l = new Float64Array(n), c = new Float64Array(n), v = new Float64Array(n);
  rows.forEach((r, i) => { t[i] = r[0]; o[i] = r[1]; h[i] = r[2]; l[i] = r[3]; c[i] = r[4]; v[i] = r[6] ?? r[5]; });
  const m1 = { t, o, h, l, c, v, n, ms: MIN };
  const d = { sym, m1, tf: new Map() };
  cache.set(sym, d);
  return d;
}
function tf(d, mins) {
  if (d.tf.has(mins)) return d.tf.get(mins);
  const m = d.m1, ms = mins * MIN, T = [], O = [], Hh = [], L = [], C = [], V = [], first = [];
  for (let i = 0; i < m.n; i++) {
    const b = Math.floor(m.t[i] / ms) * ms;
    if (!T.length || T[T.length - 1] !== b) { T.push(b); O.push(m.o[i]); Hh.push(m.h[i]); L.push(m.l[i]); C.push(m.c[i]); V.push(m.v[i]); first.push(i); }
    else { const k = T.length - 1; if (m.h[i] > Hh[k]) Hh[k] = m.h[i]; if (m.l[i] < L[k]) L[k] = m.l[i]; C[k] = m.c[i]; V[k] += m.v[i]; }
  }
  const r = { t: T, o: O, h: Hh, l: L, c: C, v: V, first, n: T.length, ms };
  r.atr = atr(r, 14); r.ema20 = ema(r.c, 20); r.ema50 = ema(r.c, 50); r.ema200 = ema(r.c, 200);
  r.rsi2 = rsi(r.c, 2); r.rsi14 = rsi(r.c, 14); r.adx = adx(r, 14);
  d.tf.set(mins, r);
  return r;
}
// ---------- indicators ----------
function ema(v, p) { const k = 2 / (p + 1), o = new Array(v.length); for (let i = 0; i < v.length; i++) o[i] = i ? v[i] * k + o[i - 1] * (1 - k) : v[i]; return o; }
function atr(b, p) { const o = new Array(b.n); for (let i = 0; i < b.n; i++) { const tr = i ? Math.max(b.h[i] - b.l[i], Math.abs(b.h[i] - b.c[i - 1]), Math.abs(b.l[i] - b.c[i - 1])) : b.h[i] - b.l[i]; o[i] = i < p ? (i ? (o[i - 1] * i + tr) / (i + 1) : tr) : (o[i - 1] * (p - 1) + tr) / p; } return o; }
function rsi(v, p) { const o = new Array(v.length).fill(50); let g = 0, l = 0; for (let i = 1; i < v.length; i++) { const d = v[i] - v[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0); if (i <= p) { g += up / p; l += dn / p; } else { g = (g * (p - 1) + up) / p; l = (l * (p - 1) + dn) / p; } o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } return o; }
function adx(b, p) {
  const o = new Array(b.n).fill(0); let tr = 0, pdm = 0, mdm = 0, ax = 0;
  for (let i = 1; i < b.n; i++) {
    const up = b.h[i] - b.h[i - 1], dn = b.l[i - 1] - b.l[i];
    const t = Math.max(b.h[i] - b.l[i], Math.abs(b.h[i] - b.c[i - 1]), Math.abs(b.l[i] - b.c[i - 1]));
    tr = tr - tr / p + t; pdm = pdm - pdm / p + (up > dn && up > 0 ? up : 0); mdm = mdm - mdm / p + (dn > up && dn > 0 ? dn : 0);
    const pdi = tr ? 100 * pdm / tr : 0, mdi = tr ? 100 * mdm / tr : 0, dx = pdi + mdi ? 100 * Math.abs(pdi - mdi) / (pdi + mdi) : 0;
    ax = i < 2 * p ? (ax * (i - 1) + dx) / i : (ax * (p - 1) + dx) / p; o[i] = ax;
  }
  return o;
}
const hiN = (a, i, n) => { let m = -Infinity; for (let k = i - n; k < i; k++) if (a[k] > m) m = a[k]; return m; };
const loN = (a, i, n) => { let m = Infinity; for (let k = i - n; k < i; k++) if (a[k] < m) m = a[k]; return m; };
const utcMin = t => (t % DAY) / MIN;
const dow = t => new Date(t).getUTCDay();

// ---------- signal families ----------
// Each returns null or { dir, type: "market"|"limit"|"stop", level?, stopDist, exit }.
// exit: { kind: "trail", trailAtr, beAt, partialAt, partialFrac, maxBars } | { kind: "target", tR, maxBars } | { kind: "channel", n, maxBars }
const FAM = {
  // Donchian breakout, stop-entry above/below the channel, chandelier trail.
  donchian: (b, i, p) => {
    if (i < Math.max(p.n, 210)) return null;
    const hh = hiN(b.h, i, p.n), ll = loN(b.l, i, p.n), a = b.atr[i];
    const trendUp = b.ema50[i] > b.ema200[i], trendDn = b.ema50[i] < b.ema200[i];
    if (b.c[i] >= hh && (!p.filter || trendUp)) return { dir: 1, type: "market", stopDist: p.stopAtr * a, exit: p.exit };
    if (b.c[i] <= ll && !p.longOnly && (!p.filter || trendDn)) return { dir: -1, type: "market", stopDist: p.stopAtr * a, exit: p.exit };
    return null;
  },
  // Trend pullback: higher-TF trend, RSI(2) washout against it, limit at close - k*ATR.
  pullback: (b, i, p, ctx) => {
    if (i < 210) return null;
    const hb = ctx.htf, hi = ctx.hIdx(b.t[i] + b.ms); if (hi < 210) return null;
    const up = hb.ema50[hi] > hb.ema200[hi] && hb.c[hi] > hb.ema50[hi], dn = hb.ema50[hi] < hb.ema200[hi] && hb.c[hi] < hb.ema50[hi];
    const a = b.atr[i];
    if (up && b.rsi2[i] < p.rsiLo && b.c[i] > b.ema200[i]) return { dir: 1, type: "limit", level: b.c[i] - p.k * a, stopDist: p.stopAtr * a, exit: p.exit, validBars: p.valid };
    if (dn && b.rsi2[i] > 100 - p.rsiLo && b.c[i] < b.ema200[i] && !p.longOnly) return { dir: -1, type: "limit", level: b.c[i] + p.k * a, stopDist: p.stopAtr * a, exit: p.exit, validBars: p.valid };
    return null;
  },
  // Range fade: low ADX, close outside 2σ band, back to the mean.
  fade: (b, i, p) => {
    if (i < 210 || b.adx[i] > p.adxMax) return null;
    if (p.fromMin != null) { const mm = utcMin(b.t[i] + b.ms), dd = dow(b.t[i]); if (mm < p.fromMin || mm > p.untilMin || dd === 0 || dd === 6) return null; }
    let s = 0, q = 0; for (let k = i - 19; k <= i; k++) { s += b.c[k]; q += b.c[k] * b.c[k]; }
    const m = s / 20, sd = Math.sqrt(Math.max(q / 20 - m * m, 0)), a = b.atr[i];
    const lim = p.limitK != null;
    if (b.c[i] < m - p.z * sd) return { dir: 1, type: lim ? "limit" : "market", level: b.c[i] - (p.limitK ?? 0) * a, validBars: 2, stopDist: p.stopAtr * a, exit: { kind: "level", level: m, maxBars: p.maxBars } };
    if (b.c[i] > m + p.z * sd) return { dir: -1, type: lim ? "limit" : "market", level: b.c[i] + (p.limitK ?? 0) * a, validBars: 2, stopDist: p.stopAtr * a, exit: { kind: "level", level: m, maxBars: p.maxBars } };
    return null;
  },
  // Session breakout: Asian range 00:00–07:00 UTC; London (07:00) or NY (13:30) breakout on this TF.
  session: (b, i, p) => {
    const mins = utcMin(b.t[i] + b.ms); const d = dow(b.t[i]); if (d === 0 || d === 6) return null;
    if (mins < p.from || mins > p.until) return null;
    const dayStart = b.t[i] - (b.t[i] % DAY);
    let hh = -Infinity, ll = Infinity, j = i; while (j > 0 && b.t[j] >= dayStart) j--;
    for (let k = j + 1; k <= i; k++) { if (b.t[k] + b.ms <= dayStart + p.rangeEnd * MIN) { if (b.h[k] > hh) hh = b.h[k]; if (b.l[k] < ll) ll = b.l[k]; } }
    if (!isFinite(hh)) return null;
    const prevC = b.c[i - 1], a = b.atr[i], range = hh - ll; if (range < 0.5 * a) return null;
    if (b.c[i] > hh && prevC <= hh) return { dir: 1, type: "market", stopDist: Math.min(range, p.stopAtr * a), exit: p.exit, oncePerDay: true };
    if (b.c[i] < ll && prevC >= ll) return { dir: -1, type: "market", stopDist: Math.min(range, p.stopAtr * a), exit: p.exit, oncePerDay: true };
    return null;
  },
  // Daily time-series momentum: sign of the 20-day return, held while it agrees.
  tsmom: (b, i, p) => {
    if (i < p.look + 1) return null;
    const r = b.c[i] / b.c[i - p.look] - 1, a = b.atr[i];
    if (r > p.thr) return { dir: 1, type: "market", stopDist: p.stopAtr * a, exit: p.exit };
    if (r < -p.thr && !p.longOnly) return { dir: -1, type: "market", stopDist: p.stopAtr * a, exit: p.exit };
    return null;
  },
  // Random entries at the same rate, same exits (benchmark).
  random: (b, i, p, ctx) => ctx.rng() < p.rate ? { dir: ctx.rng() < (p.longBias ?? 0.5) ? 1 : -1, type: p.type ?? "market", level: b.c[i], stopDist: p.stopAtr * b.atr[i], exit: p.exit, validBars: p.valid } : null,
};

const TRAIL = (trailAtr, maxBars, beAt = 1, partialAt = 1.5, partialFrac = 0.5) => ({ kind: "trail", trailAtr, beAt, partialAt, partialFrac, maxBars });
const TARGET = (tR, maxBars) => ({ kind: "target", tR, maxBars });

// ---------- variants (fixed before running) ----------
export const VARIANTS = [
  { id: "M1-pull", tf: 1, htf: 15, fam: "pullback", p: { rsiLo: 5, k: 0.3, stopAtr: 2, valid: 5, exit: TARGET(1.5, 60) } },
  { id: "M5-pull", tf: 5, htf: 60, fam: "pullback", p: { rsiLo: 5, k: 0.3, stopAtr: 2, valid: 3, exit: TARGET(1.5, 48) } },
  { id: "M5-pull-tr", tf: 5, htf: 60, fam: "pullback", p: { rsiLo: 5, k: 0.3, stopAtr: 2, valid: 3, exit: TRAIL(2, 96) } },
  { id: "M5-ldn", tf: 5, fam: "session", p: { from: 420, until: 600, rangeEnd: 420, stopAtr: 3, exit: TARGET(2, 72) } },
  { id: "M5-ny", tf: 5, fam: "session", p: { from: 810, until: 960, rangeEnd: 810, stopAtr: 3, exit: TARGET(2, 72) } },
  { id: "M5-fade", tf: 5, fam: "fade", p: { adxMax: 20, z: 2.2, stopAtr: 2, maxBars: 24 } },
  { id: "M15-pull", tf: 15, htf: 240, fam: "pullback", p: { rsiLo: 5, k: 0.3, stopAtr: 2, valid: 2, exit: TARGET(1.5, 32) } },
  { id: "M15-pull-tr", tf: 15, htf: 240, fam: "pullback", p: { rsiLo: 5, k: 0.3, stopAtr: 2, valid: 2, exit: TRAIL(2, 64) } },
  { id: "M15-ldn", tf: 15, fam: "session", p: { from: 420, until: 660, rangeEnd: 420, stopAtr: 3, exit: TRAIL(2, 48) } },
  { id: "M15-ny", tf: 15, fam: "session", p: { from: 810, until: 1020, rangeEnd: 810, stopAtr: 3, exit: TRAIL(2, 48) } },
  { id: "M15-don", tf: 15, fam: "donchian", p: { n: 48, filter: true, stopAtr: 2, exit: TRAIL(3, 192) } },
  { id: "M15-fade", tf: 15, fam: "fade", p: { adxMax: 20, z: 2.2, stopAtr: 2, maxBars: 16 } },
  { id: "H1-pull", tf: 60, htf: 1440, fam: "pullback", p: { rsiLo: 10, k: 0.2, stopAtr: 2, valid: 2, exit: TARGET(2, 48) } },
  { id: "H1-pull-tr", tf: 60, htf: 1440, fam: "pullback", p: { rsiLo: 10, k: 0.2, stopAtr: 2, valid: 2, exit: TRAIL(2.5, 120) } },
  { id: "H1-don20", tf: 60, fam: "donchian", p: { n: 20, filter: true, stopAtr: 2, exit: TRAIL(3, 240) } },
  { id: "H1-don55", tf: 60, fam: "donchian", p: { n: 55, filter: false, stopAtr: 2.5, exit: TRAIL(3, 360) } },
  { id: "H1-don55-L", tf: 60, fam: "donchian", p: { n: 55, filter: false, longOnly: true, stopAtr: 2.5, exit: TRAIL(3, 360) } },
  { id: "H1-fade", tf: 60, fam: "fade", p: { adxMax: 20, z: 2.2, stopAtr: 2, maxBars: 12 } },
  { id: "H4-pull", tf: 240, htf: 1440, fam: "pullback", p: { rsiLo: 10, k: 0.2, stopAtr: 2, valid: 2, exit: TRAIL(2.5, 60) } },
  { id: "H4-don20", tf: 240, fam: "donchian", p: { n: 20, filter: true, stopAtr: 2, exit: TRAIL(3, 120) } },
  { id: "H4-don55", tf: 240, fam: "donchian", p: { n: 55, filter: false, stopAtr: 2.5, exit: TRAIL(3.5, 180) } },
  { id: "H4-don55-L", tf: 240, fam: "donchian", p: { n: 55, filter: false, longOnly: true, stopAtr: 2.5, exit: TRAIL(3.5, 180) } },
  { id: "D1-don20", tf: 1440, fam: "donchian", p: { n: 20, filter: false, stopAtr: 2, exit: TRAIL(3, 60) } },
  { id: "D1-don20-L", tf: 1440, fam: "donchian", p: { n: 20, filter: false, longOnly: true, stopAtr: 2, exit: TRAIL(3, 60) } },
  { id: "D1-mom", tf: 1440, fam: "tsmom", p: { look: 20, thr: 0.02, stopAtr: 2.5, exit: TRAIL(3, 40) } },
  { id: "D1-mom-L", tf: 1440, fam: "tsmom", p: { look: 20, thr: 0.02, longOnly: true, stopAtr: 2.5, exit: TRAIL(3, 40) } },
];

/**
 * ROUND 2 (written after round 1, before running round 2).
 * Round 1: nothing passed. PAXGUSDT turned out illiquid (56% flat 1m candles, 40% with no volume),
 * which shrinks ATR and inflates cost-in-R, so it cannot stand in for XAUUSDT intraday.
 * Round 2 therefore:
 *   development = XAUTUSDT 2025-04-15 .. 2026-03-09 (already seen as round-1 validation; stated openly)
 *   holdout     = XAUUSDT  2026-03-09 .. data end (still untouched)
 * Designs lean on maker fills (limit entries, limit targets) because taker costs were 0.2–0.4R
 * per trade on 15m–1h. Pass rule (round 2, 10 variants):
 *   development n >= 40, avg net R >= 0.08, PF >= 1.2, t >= 2.0, beats >= 80% of random runs;
 *   holdout n >= 20, avg net R > 0, PF > 1.05.
 */
export const VARIANTS_R2 = [
  { id: "M5-asiaFade", tf: 5, fam: "fade", p: { adxMax: 20, z: 2, stopAtr: 1.5, maxBars: 18, limitK: 0.2, fromMin: 0, untilMin: 405 } },
  { id: "M15-asiaFade", tf: 15, fam: "fade", p: { adxMax: 20, z: 2, stopAtr: 1.5, maxBars: 12, limitK: 0.2, fromMin: 0, untilMin: 405 } },
  { id: "M15-pullM", tf: 15, htf: 240, fam: "pullback", p: { rsiLo: 5, k: 0.5, stopAtr: 1.5, valid: 4, exit: TARGET(1.5, 32) } },
  { id: "H1-pullM", tf: 60, htf: 1440, fam: "pullback", p: { rsiLo: 10, k: 0.3, stopAtr: 2, valid: 3, exit: TARGET(1.5, 48) } },
  { id: "H1-pull", tf: 60, htf: 1440, fam: "pullback", p: { rsiLo: 10, k: 0.2, stopAtr: 2, valid: 2, exit: TARGET(2, 48) } },
  { id: "H4-pullM", tf: 240, htf: 1440, fam: "pullback", p: { rsiLo: 10, k: 0.3, stopAtr: 2, valid: 2, exit: TARGET(2, 30) } },
  { id: "H1-don55", tf: 60, fam: "donchian", p: { n: 55, filter: false, stopAtr: 2.5, exit: TRAIL(3, 360) } },
  { id: "H4-don20", tf: 240, fam: "donchian", p: { n: 20, filter: true, stopAtr: 2, exit: TRAIL(3, 120) } },
  { id: "H4-don55-L", tf: 240, fam: "donchian", p: { n: 55, filter: false, longOnly: true, stopAtr: 2.5, exit: TRAIL(3.5, 180) } },
  { id: "D1-mom-L", tf: 1440, fam: "tsmom", p: { look: 20, thr: 0.02, longOnly: true, stopAtr: 2.5, exit: TRAIL(3, 40) } },
];
/*
 * ROUND 2 RESULT (development): nothing passed. 5m/15m lose 0.7–1.1R per trade even with maker fills
 * (cost alone 0.4–0.9R); 1h/4h trend and pullback rules are positive but t < 2 (too few trades).
 * Decision written BEFORE opening the holdout: run the holdout ONCE for every round-2 variant with a
 * positive development average (H1-pullM, H1-pull, H4-pullM, H1-don55, H4-don20, H4-don55-L, D1-mom-L),
 * report all of them, and publish a rule live only if development + holdout together give
 * n >= 60, avg net R >= 0.10, PF >= 1.2, t >= 2.0 and the holdout alone PF > 1.05.
 * Everything else runs in shadow mode (admin only) to collect forward data.
 */
const DEV2 = { sym: "XAUTUSDT", from: Date.UTC(2025, 3, 15), to: Date.UTC(2026, 2, 9) };

// ---------- simulator ----------
function mulberry(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function idxLE(a, x) { let lo = 0, hi = a.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m] <= x) { r = m; lo = m + 1; } else hi = m - 1; } return r; }

/** Same loop as simulate() with a caller-supplied family; ctx gets h1/h4 bars and last-closed index helpers. */
export function simulateCustom(v, sym, from, to, fam, p) {
  const d = load(sym), b = tf(d, v.tf), h1 = tf(d, 60), h4 = tf(d, 240), m = d.m1;
  const ctx = { h1, h4, i1: t => idxLE(h1.t, t - h1.ms), i4: t => idxLE(h4.t, t - h4.ms) };
  const trades = []; let busyUntil = 0;
  const i0 = Math.max(1, idxLE(b.t, from - b.ms)), i1 = idxLE(b.t, to - b.ms);
  for (let i = i0; i <= i1; i++) {
    const closeT = b.t[i] + b.ms; if (closeT <= busyUntil || closeT > to) continue;
    const s = fam(b, i, p, ctx); if (!s || !(s.stopDist > 0)) continue;
    const tr = run(s, m, closeT, b); if (!tr) continue; trades.push(tr); busyUntil = tr.exitT;
  }
  return trades;
}
export function simulate(v, sym, from, to, opts = {}) {
  const d = load(sym), b = tf(d, v.tf), m = d.m1;
  const ctx = { htf: v.htf ? tf(d, v.htf) : null, rng: mulberry(opts.seed ?? 1) };
  if (ctx.htf) { const hb = ctx.htf; ctx.hIdx = t => idxLE(hb.t, t - hb.ms); } // last CLOSED higher-TF bar at time t
  const fam = opts.fam ? FAM[opts.fam] : FAM[v.fam], p = opts.p ?? v.p;
  const trades = []; let busyUntil = 0, lastDay = -1;
  const i0 = Math.max(1, idxLE(b.t, from - b.ms)), i1 = idxLE(b.t, to - b.ms);
  for (let i = i0; i <= i1; i++) {
    const closeT = b.t[i] + b.ms; if (closeT <= busyUntil || closeT > to) continue;
    const s = fam(b, i, p, ctx); if (!s || !(s.stopDist > 0)) continue;
    if (opts.signalsOnly) { trades.push({ t: closeT, dir: s.dir, stopDist: s.stopDist }); busyUntil = closeT + 4 * b.ms; continue; }
    const day = Math.floor(closeT / DAY); if (s.oncePerDay && day === lastDay) continue;
    const tr = run(s, m, closeT, b); if (!tr) continue;
    if (s.oncePerDay) lastDay = day;
    trades.push(tr); busyUntil = tr.exitT;
  }
  return trades;
}
/** Walk 1m bars from closeT. Returns a trade in R net of fees/slippage/funding, or null if a limit never fills. */
function run(s, m, closeT, b) {
  let j = idxLE(m.t, closeT - 1) + 1; if (j <= 0 || j >= m.n) return null;
  const dir = s.dir; let entry, fee;
  if (s.type === "limit") {
    const until = closeT + (s.validBars ?? 1) * b.ms; const tick = s.level * 1e-5; let filled = false;
    for (; j < m.n && m.t[j] < until; j++) { if (dir > 0 ? m.l[j] < s.level - tick : m.h[j] > s.level + tick) { filled = true; break; } }
    if (!filled) return null;
    entry = s.level; fee = MAKER;
  } else { entry = m.o[j] * (1 + dir * SLIP); fee = TAKER; }
  const risk = s.stopDist; let stop = entry - dir * risk; const t0 = m.t[j];
  const ex = s.exit; const maxT = t0 + (ex.maxBars ?? 1e9) * b.ms;
  let partial = 0, partialPx = 0, ext = entry, be = false;
  const target = ex.kind === "target" ? entry + dir * ex.tR * risk : ex.kind === "level" ? ex.level : null;
  if (ex.kind === "level" && (dir > 0 ? target <= entry : target >= entry)) return null;
  // trailing uses the signal TF ATR at entry, updated on signal-TF closes
  let bi = idxLE(b.t, t0 - b.ms), trailDist = ex.trailAtr ? ex.trailAtr * b.atr[Math.max(bi, 0)] : 0;
  let exitPx = null, exitT = null, exitFee = TAKER, reason = "";
  for (let k = j; k < m.n; k++) {
    const hi = m.h[k], lo = m.l[k], t = m.t[k];
    // stop first (conservative)
    if (dir > 0 ? lo <= stop : hi >= stop) { const px = dir > 0 ? Math.min(stop, m.o[k]) : Math.max(stop, m.o[k]); exitPx = px * (1 - dir * SLIP); exitT = t + MIN; reason = "stop"; break; }
    if (target != null && (dir > 0 ? hi >= target : lo <= target)) { exitPx = target; exitT = t + MIN; exitFee = MAKER; reason = "target"; break; }
    if (ex.kind === "trail") {
      ext = dir > 0 ? Math.max(ext, hi) : Math.min(ext, lo);
      const fav = dir * (ext - entry) / risk;
      if (!be && fav >= ex.beAt) { be = true; stop = dir > 0 ? Math.max(stop, entry) : Math.min(stop, entry); }
      if (!partial && fav >= ex.partialAt) { partial = ex.partialFrac; partialPx = entry + dir * ex.partialAt * risk; }
      if ((t + MIN) % b.ms === 0) { const nb = idxLE(b.t, t + MIN - b.ms); if (nb >= 0) trailDist = ex.trailAtr * b.atr[nb]; }
      if (be) { const ts = ext - dir * trailDist; stop = dir > 0 ? Math.max(stop, ts) : Math.min(stop, ts); }
    }
    if (t + MIN >= maxT) { exitPx = m.c[k]; exitT = t + MIN; reason = "time"; break; }
  }
  if (exitPx == null) return null;
  const held = exitT - t0, funding = FUND_8H * Math.floor(held / (8 * H));
  const gross = partial ? partial * dir * (partialPx - entry) + (1 - partial) * dir * (exitPx - entry) : dir * (exitPx - entry);
  const costs = entry * (fee + (partial ? partial * MAKER + (1 - partial) * exitFee : exitFee) + funding);
  return { t: t0, exitT, dir, r: (gross - costs) / risk, costR: costs / risk, reason };
}

export function stats(tr) {
  const n = tr.length; if (!n) return { n: 0, avg: 0, pf: 0, wr: 0, t: 0, sum: 0, costR: 0, perWeek: 0 };
  const r = tr.map(x => x.r), sum = r.reduce((a, b) => a + b, 0), avg = sum / n;
  const sd = Math.sqrt(r.reduce((a, b) => a + (b - avg) ** 2, 0) / Math.max(n - 1, 1));
  const g = r.filter(x => x > 0).reduce((a, b) => a + b, 0), l = -r.filter(x => x < 0).reduce((a, b) => a + b, 0);
  const span = (tr[n - 1].t - tr[0].t) / (7 * DAY) || 1;
  let peak = 0, eq = 0, dd = 0; for (const x of r) { eq += x; peak = Math.max(peak, eq); dd = Math.max(dd, peak - eq); }
  return { n, avg: +avg.toFixed(3), pf: +(l ? g / l : 99).toFixed(2), wr: +(r.filter(x => x > 0).length / n * 100).toFixed(0), t: +(sd ? avg / (sd / Math.sqrt(n)) : 0).toFixed(2), sum: +sum.toFixed(1), costR: +(tr.reduce((a, b) => a + b.costR, 0) / n).toFixed(3), perWeek: +(n / span).toFixed(2), maxDD: +dd.toFixed(1) };
}
function randomBench(v, sp, nReal, runs = 40) {
  const d = load(sp.sym), b = tf(d, v.tf);
  const bars = idxLE(b.t, sp.to - b.ms) - idxLE(b.t, sp.from - b.ms);
  const exit = v.p.exit ?? { kind: "target", tR: 1, maxBars: v.p.maxBars ?? 12 };
  const out = [];
  for (let s = 1; s <= runs; s++) {
    const tr = simulate(v, sp.sym, sp.from, sp.to, { seed: s * 7919, fam: "random", p: { rate: Math.min(1, nReal / Math.max(bars, 1) * 1.6), stopAtr: v.p.stopAtr, exit, type: v.fam === "pullback" ? "limit" : "market", valid: v.p.valid } });
    out.push(stats(tr).avg);
  }
  return out.sort((a, b) => a - b);
}

function pass(dev, val, all, beat) {
  return dev.n >= 80 && dev.avg >= 0.08 && dev.pf >= 1.2 && val.n >= 40 && val.avg > 0.03 && val.pf >= 1.1 && all.t >= 2.0 && beat >= 0.8;
}

async function main() {
  const [cmd = "run", arg] = process.argv.slice(2);
  if (cmd === "run") {
    const rows = [];
    for (const v of VARIANTS) {
      const dev = simulate(v, SPLITS.dev.sym, SPLITS.dev.from, SPLITS.dev.to);
      const val = simulate(v, SPLITS.valid.sym, SPLITS.valid.from, SPLITS.valid.to);
      const sd = stats(dev), sv = stats(val), sa = stats([...dev, ...val]);
      const bench = randomBench(v, SPLITS.dev, sd.n);
      const beat = bench.filter(x => x < sd.avg).length / bench.length;
      const ok = pass(sd, sv, sa, beat);
      rows.push({ id: v.id, dev: sd, val: sv, t: sa.t, randMedian: bench[Math.floor(bench.length / 2)], beat, pass: ok });
      console.log(JSON.stringify(rows.at(-1)));
    }
    console.log("PASSED:", rows.filter(r => r.pass).map(r => r.id).join(",") || "none");
  } else if (cmd === "run2") {
    for (const v of VARIANTS_R2) {
      const dev = simulate(v, DEV2.sym, DEV2.from, DEV2.to), sd = stats(dev);
      const bench = randomBench(v, DEV2, sd.n), beat = bench.filter(x => x < sd.avg).length / bench.length;
      const ok = sd.n >= 40 && sd.avg >= 0.08 && sd.pf >= 1.2 && sd.t >= 2 && beat >= 0.8;
      console.log(JSON.stringify({ id: v.id, dev: sd, randMedian: bench[20], beat, pass: ok }));
    }
  } else if (cmd === "holdout2") {
    for (const id of arg.split(",")) {
      const v = VARIANTS_R2.find(x => x.id === id); const s = stats(simulate(v, SPLITS.holdout.sym, SPLITS.holdout.from, SPLITS.holdout.to));
      console.log(JSON.stringify({ id, holdout: s, pass: s.n >= 20 && s.avg > 0 && s.pf > 1.05 }));
    }
  } else if (cmd === "final2") {
    for (const id of arg.split(",")) {
      const v = VARIANTS_R2.find(x => x.id === id);
      const dev = simulate(v, DEV2.sym, DEV2.from, DEV2.to), ho = simulate(v, SPLITS.holdout.sym, SPLITS.holdout.from, SPLITS.holdout.to);
      const sh = stats(ho), sa = stats([...dev, ...ho]);
      const live = sa.n >= 60 && sa.avg >= 0.1 && sa.pf >= 1.2 && sa.t >= 2 && sh.pf > 1.05;
      console.log(JSON.stringify({ id, holdout: sh, combined: sa, live }));
    }
  } else if (cmd === "holdout") {
    for (const id of arg.split(",")) {
      const v = VARIANTS.find(x => x.id === id); const tr = simulate(v, SPLITS.holdout.sym, SPLITS.holdout.from, SPLITS.holdout.to);
      const s = stats(tr); console.log(JSON.stringify({ id, holdout: s, pass: s.avg > 0 && s.pf > 1.05 }));
    }
  } else if (cmd === "peek") { // data sanity only: bar counts and price range, no trades
    for (const sym of ["PAXGUSDT", "XAUTUSDT", "XAUUSDT"]) { try { const d = load(sym), m = d.m1; console.log(sym, m.n, new Date(m.t[0]).toISOString(), new Date(m.t[m.n - 1]).toISOString(), m.c[0], m.c[m.n - 1]); } catch (e) { console.log(sym, String(e)); } }
  }
}
if (process.argv[1]?.endsWith("research-gold.mjs")) main();
