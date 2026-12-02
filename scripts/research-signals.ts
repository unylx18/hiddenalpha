/**
 * Signal-rule research with a train / validation / holdout split.
 *   ./scripts/research-signals.sh fetch          # download 360d of 15m candles (cached)
 *   ./scripts/research-signals.sh run <family>   # family: A | B | C | D | all
 *   ./scripts/research-signals.sh holdout <name> # evaluate ONE pre-chosen variant on the holdout
 *   ./scripts/research-signals.sh fetch-deriv    # funding history + hourly open interest (cached)
 *
 * Round 4 (families F, O, L) uses positioning data instead of price indicators,
 * and charges/credits funding for every settlement a position is held through.
 *
 * Splits (by signal time, days before the data end):
 *   train      360 -> 180   used to pick candidates
 *   validation 180 -> 90    must stay positive after fees
 *   holdout     90 -> 0     opened once, for the single finalist
 * Pre-registered pass rule: >= 100 trades in train, avg R after fees > 0 and
 * profit factor > 1.1 in train, avg R after fees > 0 in validation.
 *
 * Execution model (conservative):
 * - signals at 1h bar close, only closed bars are visible (no look-ahead);
 * - lifecycle on 15m candles; stop and target in the same candle = loss;
 * - entry must fill within 3 bars, max hold 48 bars then exit at close;
 * - one position per symbol, at most 2 open positions per side;
 * - fees: taker 0.055% (market entry, stop, timeout), maker 0.02% (limit entry,
 *   take-profit limit), plus 0.02% slippage on stops. Funding ignored.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { getBybitKlines } from "@/lib/market-data/bybit";
import { calculateV2Context, type AnalysisCandle } from "@/lib/trading/v2/stateless-analysis";
import { buildSignalPlan, DEFAULT_PLAN_OPTIONS } from "@/lib/trading/v2/signal-plan";
import { resolveSignal } from "@/lib/trading/v2/signal-lifecycle";
import { SCAN_SYMBOLS } from "@/lib/trading/v2/signal-scanner";

const DIR = process.env.HA_RESEARCH_DIR ?? "/tmp/ha-research";
const DAY = 86_400_000, H = 3_600_000, M15 = 900_000;
const TAKER = 0.00055, MAKER = 0.0002, SLIP = 0.0002;
const HISTORY_DAYS = 380; // 360 days of signals + warm-up

type C = { t: number; o: number; h: number; l: number; c: number; v: number };
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

// ---------- data ----------
async function fetchSymbol(symbol: string) {
  const file = `${DIR}/${symbol}.json`;
  if (existsSync(file)) return;
  const out = new Map<number, C>();
  let end: number | undefined;
  const from = Date.now() - HISTORY_DAYS * DAY;
  for (let page = 0; page < 60; page++) {
    let rows;
    for (let attempt = 0; ; attempt++) {
      try { await sleep(250); rows = await getBybitKlines(symbol, "15", 1000, end); break; }
      catch (e) { if (attempt > 6) throw e; await sleep(2000 * (attempt + 1)); }
    }
    if (!rows.length) break;
    for (const r of rows) out.set(r.openTime, { t: r.openTime, o: +r.open, h: +r.high, l: +r.low, c: +r.close, v: +r.volume });
    const oldest = Math.min(...rows.map(r => r.openTime));
    if (oldest <= from) break;
    end = oldest - 1;
  }
  const rows = [...out.values()].sort((a, b) => a.t - b.t);
  writeFileSync(file, JSON.stringify(rows));
  console.log(`${symbol}: ${rows.length} candles ${new Date(rows[0].t).toISOString()} -> ${new Date(rows.at(-1)!.t).toISOString()}`);
}

const API = "https://api.bybit.id";
async function getJson(url: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      await sleep(150);
      const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
      const j = await res.json() as { retCode: number; retMsg: string; result: Record<string, unknown> };
      if (j.retCode !== 0) throw new Error(j.retMsg);
      return j.result;
    } catch (e) { if (attempt > 6) throw e; await sleep(1500 * (attempt + 1)); }
  }
}
async function fetchDeriv(symbol: string) {
  const from = Date.now() - HISTORY_DAYS * DAY;
  const fFile = `${DIR}/${symbol}-funding.json`;
  if (!existsSync(fFile)) {
    const out = new Map<number, number>(); let end = Date.now();
    for (let page = 0; page < 40; page++) {
      const r = await getJson(`${API}/v5/market/funding/history?category=linear&symbol=${symbol}&limit=200&endTime=${end}`);
      const list = (r.list as { fundingRate: string; fundingRateTimestamp: string }[]) ?? [];
      if (!list.length) break;
      for (const x of list) out.set(+x.fundingRateTimestamp, +x.fundingRate);
      const oldest = Math.min(...list.map(x => +x.fundingRateTimestamp));
      if (oldest <= from) break;
      end = oldest - 1;
    }
    const rows = [...out.entries()].sort((a, b) => a[0] - b[0]);
    writeFileSync(fFile, JSON.stringify(rows));
    console.log(`${symbol} funding: ${rows.length} from ${new Date(rows[0][0]).toISOString()}`);
  }
  const oFile = `${DIR}/${symbol}-oi.json`;
  if (!existsSync(oFile)) {
    const out = new Map<number, number>(); let end = Date.now();
    for (let page = 0; page < 80; page++) {
      const r = await getJson(`${API}/v5/market/open-interest?category=linear&symbol=${symbol}&intervalTime=1h&limit=200&endTime=${end}`);
      const list = (r.list as { openInterest: string; timestamp: string }[]) ?? [];
      if (!list.length) break;
      for (const x of list) out.set(+x.timestamp, +x.openInterest);
      const oldest = Math.min(...list.map(x => +x.timestamp));
      if (oldest <= from) break;
      end = oldest - 1;
    }
    const rows = [...out.entries()].sort((a, b) => a[0] - b[0]);
    writeFileSync(oFile, JSON.stringify(rows));
    console.log(`${symbol} OI: ${rows.length} from ${new Date(rows[0][0]).toISOString()}`);
  }
}

function aggregate(rows: C[], ms: number): C[] {
  const out: C[] = [];
  const need = ms / M15;
  let cur: C | null = null, n = 0;
  for (const r of rows) {
    const bucket = Math.floor(r.t / ms) * ms;
    if (!cur || cur.t !== bucket) {
      if (cur && n === need) out.push(cur);
      cur = { t: bucket, o: r.o, h: r.h, l: r.l, c: r.c, v: r.v }; n = 1;
    } else { cur.h = Math.max(cur.h, r.h); cur.l = Math.min(cur.l, r.l); cur.c = r.c; cur.v += r.v; n++; }
  }
  if (cur && n === need) out.push(cur);
  return out;
}

// ---------- indicators ----------
function ema(v: number[], p: number) { const k = 2 / (p + 1); const o: number[] = []; v.forEach((x, i) => o.push(i ? x * k + o[i - 1] * (1 - k) : x)); return o; }
function atr(c: C[], p = 14) {
  const tr = c.map((x, i) => i ? Math.max(x.h - x.l, Math.abs(x.h - c[i - 1].c), Math.abs(x.l - c[i - 1].c)) : x.h - x.l);
  const o: number[] = []; tr.forEach((x, i) => o.push(i < p ? (i ? (o[i - 1] * i + x) / (i + 1) : x) : (o[i - 1] * (p - 1) + x) / p)); return o;
}
function rsi(c: C[], p = 14) {
  const o: number[] = [50]; let g = 0, l = 0;
  for (let i = 1; i < c.length; i++) {
    const d = c[i].c - c[i - 1].c;
    if (i <= p) { g += Math.max(d, 0); l += Math.max(-d, 0); o.push(50); if (i === p) { g /= p; l /= p; } continue; }
    g = (g * (p - 1) + Math.max(d, 0)) / p; l = (l * (p - 1) + Math.max(-d, 0)) / p;
    o.push(l === 0 ? 100 : 100 - 100 / (1 + g / l));
  }
  return o;
}
type Series = { c: C[]; closeAt: number[]; ema20: number[]; ema50: number[]; ema200: number[]; atr: number[]; rsi: number[] };
function series(c: C[], ms: number): Series {
  const cl = c.map(x => x.c);
  return { c, closeAt: c.map(x => x.t + ms), ema20: ema(cl, 20), ema50: ema(cl, 50), ema200: ema(cl, 200), atr: atr(c), rsi: rsi(c) };
}
/** Index of the last bar closed at or before t. */
function lastClosed(s: Series, t: number) {
  let lo = 0, hi = s.closeAt.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (s.closeAt[m] <= t) { ans = m; lo = m + 1; } else hi = m - 1; }
  return ans;
}

// ---------- strategies ----------
type Side = "LONG" | "SHORT";
type Cand = { side: Side; entry: number; stop: number; tp: number; limit: boolean };
type Deriv = { ft: number[]; fr: number[]; fz: number[]; ot: number[]; ov: number[] };
type Ctx = { sym: string; t: number; m15: C[]; h1: Series; h4: Series; d1: Series; i1: number; i4: number; id: number; dv?: Deriv };
type Variant = {
  name: string; family: "A" | "B" | "C" | "D" | "F" | "O" | "L"; gen: (x: Ctx) => Cand | null;
  /** Daily variants decide only at the daily close and hold up to 20 days. */
  daily?: boolean;
};

const dailyTrend = (x: Ctx): Side | null => {
  if (x.id < 60) return null;
  const close = x.d1.c[x.id].c, e = x.d1.ema50[x.id], prev = x.d1.ema50[x.id - 5];
  if (close > e && e > prev) return "LONG";
  if (close < e && e < prev) return "SHORT";
  return null;
};
const fourHourTrend = (x: Ctx): Side | null => {
  if (x.i4 < 60) return null;
  const a = x.h4.ema20[x.i4], b = x.h4.ema50[x.i4];
  return a > b ? "LONG" : a < b ? "SHORT" : null;
};
function withLimit(c: Cand, offsetAtr: number, atrV: number): Cand {
  const dir = c.side === "LONG" ? 1 : -1, shift = offsetAtr * atrV;
  return { ...c, entry: c.entry - dir * shift, stop: c.stop - dir * shift, tp: c.tp - dir * shift, limit: true };
}

// Family A: current Alpha engine (live default: 1h signal, 4h bias must agree).
const realNow = Date.now;
const alphaCache = new Map<string, ReturnType<typeof calculateV2Context> | null>();
function alpha(sym: string, tf: "1h" | "4h", s: Series, idx: number, ms: number) {
  const key = `${sym}|${tf}|${idx}`;
  if (alphaCache.has(key)) return alphaCache.get(key)!;
  let res = null;
  if (idx >= 200) {
    const candles: AnalysisCandle[] = s.c.slice(Math.max(0, idx - 309), idx + 1).map(k => ({
      openTime: k.t, timestamp: new Date(k.t).toISOString(), open: k.o, high: k.h, low: k.l, close: k.c, volume: k.v,
    }) as AnalysisCandle);
    Date.now = () => s.closeAt[idx] + 1000;
    try {
      res = calculateV2Context({ symbol: sym, timeframe: tf, duration: ms, provider: "bybit", marketType: "crypto",
        volumeKind: "traded_contracts", requireContinuousHistory: true, candles });
    } catch { res = null; } finally { Date.now = realNow; }
  }
  alphaCache.set(key, res);
  return res;
}
function alphaCand(x: Ctx, minStopAtr: number, needDaily: boolean): Cand | null {
  const p = alpha(x.sym, "1h", x.h1, x.i1, H);
  const a = p?.alpha as { market: { bias: "BULLISH" | "BEARISH" | "NEUTRAL"; confidence: number }; volatility?: { value: number }; keyLevels?: { referenceClose: number; r1: number | null; r2: number | null; s1: number | null; s2: number | null } } | undefined;
  if (!a?.keyLevels) return null;
  const plan = buildSignalPlan({ bias: a.market.bias, confidence: a.market.confidence, close: a.keyLevels.referenceClose,
    atr: a.volatility?.value ?? null, levels: a.keyLevels }, { ...DEFAULT_PLAN_OPTIONS, minStopAtr });
  if (plan.status !== "SIGNAL") return null;
  const htf = alpha(x.sym, "4h", x.h4, x.i4, 4 * H)?.alpha.market.bias;
  if ((plan.side === "LONG" ? "BULLISH" : "BEARISH") !== htf) return null;
  if (needDaily && dailyTrend(x) !== plan.side) return null;
  return { side: plan.side, entry: plan.entry, stop: plan.stop, tp: plan.tp1, limit: false };
}

// Family B: 4h Donchian breakout in the direction of the daily trend.
function donchian(x: Ctx, look: number, stopAtr: number, tpR: number): Cand | null {
  const d = dailyTrend(x); if (!d || x.i4 < look + 1) return null;
  const prev = x.h4.c.slice(x.i4 - look + 1, x.i4 + 1); // last `look` closed 4h bars
  const hh = Math.max(...prev.map(k => k.h)), ll = Math.min(...prev.map(k => k.l));
  const close = x.h1.c[x.i1].c, prevClose = x.h1.c[x.i1 - 1].c, a4 = x.h4.atr[x.i4];
  if (d === "LONG" && close > hh && prevClose <= hh) return { side: "LONG", entry: close, stop: close - stopAtr * a4, tp: close + tpR * stopAtr * a4, limit: false };
  if (d === "SHORT" && close < ll && prevClose >= ll) return { side: "SHORT", entry: close, stop: close + stopAtr * a4, tp: close - tpR * stopAtr * a4, limit: false };
  return null;
}
// The breakout level is excluded from its own channel: use bars before the current 4h one.
function donchianPrior(x: Ctx, look: number, stopAtr: number, tpR: number): Cand | null {
  return donchian({ ...x, i4: x.i4 - 1 }, look, stopAtr, tpR);
}

// Family C: 1h RSI pullback inside a 4h + daily trend.
function pullback(x: Ctx, level: number, tpR: number): Cand | null {
  const d = dailyTrend(x), t4 = fourHourTrend(x); if (!d || d !== t4 || x.i1 < 30) return null;
  const r = x.h1.rsi[x.i1], rp = x.h1.rsi[x.i1 - 1], a1 = x.h1.atr[x.i1], close = x.h1.c[x.i1].c;
  const recent = x.h1.c.slice(x.i1 - 5, x.i1 + 1);
  if (d === "LONG" && rp < level && r >= level) {
    const stop = Math.min(Math.min(...recent.map(k => k.l)) - 0.2 * a1, close - 1.25 * a1);
    return { side: "LONG", entry: close, stop, tp: close + tpR * (close - stop), limit: false };
  }
  if (d === "SHORT" && rp > 100 - level && r <= 100 - level) {
    const stop = Math.max(Math.max(...recent.map(k => k.h)) + 0.2 * a1, close + 1.25 * a1);
    return { side: "SHORT", entry: close, stop, tp: close - tpR * (stop - close), limit: false };
  }
  return null;
}

// Family D (round 2): daily trend following, wide stops so fees are ~0.02R.
function btcTrend(x: Ctx, data: DataMap): Side | null {
  const b = data.get("BTCUSDT"); if (!b) return null;
  const i = lastClosed(b.d1, x.t); if (i < 60) return null;
  const c = b.d1.c[i].c, e = b.d1.ema50[i];
  return c > e ? "LONG" : c < e ? "SHORT" : null;
}
function dailyBreakout(x: Ctx, data: DataMap | null, look: number, tpR: number): Cand | null {
  if (x.id < Math.max(look + 2, 60)) return null;
  const prior = x.d1.c.slice(x.id - look, x.id); // channel excludes today's bar
  const hh = Math.max(...prior.map(k => k.h)), ll = Math.min(...prior.map(k => k.l));
  const k = x.d1.c[x.id], a = x.d1.atr[x.id], close = k.c;
  const regime = data ? btcTrend(x, data) : null;
  if (close > hh && close > x.d1.ema200[x.id] && (!data || regime === "LONG"))
    return { side: "LONG", entry: close, stop: close - 2 * a, tp: close + tpR * 2 * a, limit: false };
  if (close < ll && close < x.d1.ema200[x.id] && (!data || regime === "SHORT"))
    return { side: "SHORT", entry: close, stop: close + 2 * a, tp: close - tpR * 2 * a, limit: false };
  return null;
}
function dailyCross(x: Ctx, tpR: number): Cand | null {
  if (x.id < 210) return null;
  const f = x.d1.ema20, sl = x.d1.ema50, i = x.id, close = x.d1.c[i].c, a = x.d1.atr[i];
  if (f[i - 1] <= sl[i - 1] && f[i] > sl[i] && close > x.d1.ema200[i]) return { side: "LONG", entry: close, stop: close - 2 * a, tp: close + tpR * 2 * a, limit: false };
  if (f[i - 1] >= sl[i - 1] && f[i] < sl[i] && close < x.d1.ema200[i]) return { side: "SHORT", entry: close, stop: close + 2 * a, tp: close - tpR * 2 * a, limit: false };
  return null;
}

// ---------- Round 4: positioning data ----------
/** Index of the last element <= t in a sorted time array. */
function idxAt(ts: number[], t: number) { let lo = 0, hi = ts.length - 1, a = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (ts[m] <= t) { a = m; lo = m + 1; } else hi = m - 1; } return a; }
function zScores(v: number[], look: number) {
  return v.map((x, i) => {
    if (i < look) return NaN;
    const w = v.slice(i - look, i), m = w.reduce((a, b) => a + b, 0) / look;
    const sd = Math.sqrt(w.reduce((a, b) => a + (b - m) ** 2, 0) / look);
    return sd > 0 ? (x - m) / sd : 0;
  });
}
const bracket = (side: Side, entry: number, stopDist: number, tpR: number): Cand =>
  side === "LONG" ? { side, entry, stop: entry - stopDist, tp: entry + tpR * stopDist, limit: false }
                  : { side, entry, stop: entry + stopDist, tp: entry - tpR * stopDist, limit: false };

// F: extreme funding = crowded side; enter against it once price turns (close crosses the 1h EMA20).
function fundingFade(x: Ctx, mode: "z" | "abs", thr: number, tpR: number): Cand | null {
  const d = x.dv; if (!d || x.i1 < 30) return null;
  const j = idxAt(d.ft, x.t); if (j < 0) return null;
  const level = mode === "z" ? d.fz[j] : d.fr[j]; if (!Number.isFinite(level)) return null;
  const c = x.h1.c[x.i1].c, p = x.h1.c[x.i1 - 1].c, e = x.h1.ema20[x.i1], ep = x.h1.ema20[x.i1 - 1], a4 = x.h4.atr[x.i4];
  if (level >= thr && p >= ep && c < e) return bracket("SHORT", c, 1.5 * a4, tpR);
  if (level <= -thr && p <= ep && c > e) return bracket("LONG", c, 1.5 * a4, tpR);
  return null;
}
// O: price and OI both up sharply in 24h = crowded longs; short when the 1h close breaks the last 4h low.
function oiCrowding(x: Ctx, retThr: number, oiThr: number, tpR: number): Cand | null {
  const d = x.dv; if (!d || x.i1 < 30) return null;
  const j = idxAt(d.ot, x.t); if (j < 24) return null;
  const oiChg = d.ov[j] / d.ov[j - 24] - 1;
  const c = x.h1.c[x.i1].c, ret = c / x.h1.c[x.i1 - 24].c - 1, a4 = x.h4.atr[x.i4];
  const prior = x.h1.c.slice(x.i1 - 4, x.i1);
  if (ret >= retThr && oiChg >= oiThr && c < Math.min(...prior.map(k => k.l))) return bracket("SHORT", c, 1.5 * a4, tpR);
  if (ret <= -retThr && oiChg >= oiThr && c > Math.max(...prior.map(k => k.h))) return bracket("LONG", c, 1.5 * a4, tpR);
  return null;
}
// L: liquidation flush proxy = big 1h candle while OI drops; fade it.
function flushFade(x: Ctx, atrMult: number, oiDrop: number, tpR: number): Cand | null {
  const d = x.dv; if (!d || x.i1 < 30) return null;
  const j = idxAt(d.ot, x.t); if (j < 1) return null;
  const oiChg = d.ov[j] / d.ov[j - 1] - 1;
  const k = x.h1.c[x.i1], a1 = x.h1.atr[x.i1 - 1], body = k.c - k.o;
  if (oiChg > -oiDrop || Math.abs(body) < atrMult * a1) return null;
  if (body < 0) { const stop = k.l - 0.25 * a1; return bracket("LONG", k.c, k.c - stop, tpR); }
  const stop = k.h + 0.25 * a1; return bracket("SHORT", k.c, stop - k.c, tpR);
}

const lim = (g: (x: Ctx) => Cand | null) => (x: Ctx) => { const c = g(x); return c ? withLimit(c, 0.25, x.h1.atr[x.i1]) : null; };

export const VARIANTS: Variant[] = [
  { name: "A0 live engine (baseline)", family: "A", gen: x => alphaCand(x, 0.75, false) },
  { name: "A1 engine, stop >= 1.25 ATR", family: "A", gen: x => alphaCand(x, 1.25, false) },
  { name: "A2 engine + daily trend", family: "A", gen: x => alphaCand(x, 0.75, true) },
  { name: "A3 engine + daily trend + stop 1.25", family: "A", gen: x => alphaCand(x, 1.25, true) },
  { name: "A4 A3 + limit entry", family: "A", gen: lim(x => alphaCand(x, 1.25, true)) },
  { name: "B1 donchian20 4h, 1.5ATR, 2R", family: "B", gen: x => donchianPrior(x, 20, 1.5, 2) },
  { name: "B2 donchian20 4h, 1.5ATR, 3R", family: "B", gen: x => donchianPrior(x, 20, 1.5, 3) },
  { name: "B3 donchian20 4h, 2ATR, 2R", family: "B", gen: x => donchianPrior(x, 20, 2, 2) },
  { name: "B4 donchian55 4h, 1.5ATR, 2R", family: "B", gen: x => donchianPrior(x, 55, 1.5, 2) },
  { name: "B5 B1 + limit entry", family: "B", gen: lim(x => donchianPrior(x, 20, 1.5, 2)) },
  { name: "C1 pullback rsi35, 2R", family: "C", gen: x => pullback(x, 35, 2) },
  { name: "C2 pullback rsi35, 1.5R", family: "C", gen: x => pullback(x, 35, 1.5) },
  { name: "C3 pullback rsi40, 2R", family: "C", gen: x => pullback(x, 40, 2) },
  { name: "C4 pullback rsi30, 2R", family: "C", gen: x => pullback(x, 30, 2) },
  { name: "C5 C1 + limit entry", family: "C", gen: lim(x => pullback(x, 35, 2)) },
  // Round 2, registered after round 1 failed. Pass rule for D: train >= 40 trades,
  // avg net R > 0 and PF > 1.2; validation >= 25 trades and avg net R > 0.
  { name: "D1 daily donchian20 + BTC regime, 3R", family: "D", daily: true, gen: x => dailyBreakout(x, DATA, 20, 3) },
  { name: "D2 daily donchian20 + BTC regime, 2R", family: "D", daily: true, gen: x => dailyBreakout(x, DATA, 20, 2) },
  { name: "D3 daily donchian20, no regime, 3R", family: "D", daily: true, gen: x => dailyBreakout(x, null, 20, 3) },
  { name: "D4 daily ema20/50 cross + ema200, 3R", family: "D", daily: true, gen: x => dailyCross(x, 3) },
  // Round 4, registered before running. Pass rule for F/O/L: train >= 60 trades,
  // avg net R > 0 (fees AND funding) and PF > 1.15; validation >= 30 trades, avg net R > 0.
  { name: "F1 funding z>=2 fade, 2R", family: "F", gen: x => fundingFade(x, "z", 2, 2) },
  { name: "F2 funding z>=2.5 fade, 2R", family: "F", gen: x => fundingFade(x, "z", 2.5, 2) },
  { name: "F3 funding |rate|>=0.03% fade, 2R", family: "F", gen: x => fundingFade(x, "abs", 0.0003, 2) },
  { name: "O1 OI crowding ret3% oi8%, 2R", family: "O", gen: x => oiCrowding(x, 0.03, 0.08, 2) },
  { name: "O2 OI crowding ret5% oi12%, 2R", family: "O", gen: x => oiCrowding(x, 0.05, 0.12, 2) },
  { name: "L1 flush fade 2.5ATR oi-2%, 1.5R", family: "L", gen: x => flushFade(x, 2.5, 0.02, 1.5) },
  { name: "L2 flush fade 2.5ATR oi-2%, 2R", family: "L", gen: x => flushFade(x, 2.5, 0.02, 2) },
  { name: "L3 flush fade 3.5ATR oi-3%, 1.5R", family: "L", gen: x => flushFade(x, 3.5, 0.03, 1.5) },
];

// ---------- simulation ----------
type DataMap = Map<string, { m15: C[]; h1: Series; h4: Series; d1: Series; dv?: Deriv }>;
let DATA: DataMap | null = null;
type Trade = { sym: string; side: Side; signalAt: number; status: string; r: number; feeR: number; closedAt: number };

function simulate(v: Variant, data: DataMap, from: number, to: number) {
  const trades: Trade[] = [];
  type Open = Cand & { sym: string; signalAt: number };
  let active: Open[] = [];
  const syms = [...data.keys()];
  const life = v.daily
    ? { candleMs: M15, barMs: DAY, entryWindowBars: 1, maxHoldBars: 20 }
    : { candleMs: M15, barMs: H, entryWindowBars: 3, maxHoldBars: 48 };
  const span = Math.ceil((life.entryWindowBars + life.maxHoldBars + 2) * life.barMs / M15);
  const settle = (a: Open, now: number) => {
    const d = data.get(a.sym)!;
    let lo = 0, hi = d.m15.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (d.m15[m].t < a.signalAt) lo = m + 1; else hi = m; }
    const slice = d.m15.slice(lo, lo + span).map(k => ({ openTime: k.t, high: k.h, low: k.l, close: k.c }));
    return resolveSignal({ side: a.side, entry: a.entry, stop: a.stop, takeProfit: a.tp, signalAt: a.signalAt }, slice, now, life);
  };
  for (let t = Math.ceil(from / H) * H; t < to; t += H) {
    const next: Open[] = [];
    for (const a of active) {
      const r = settle(a, t);
      if (r.status === "PENDING" || r.status === "OPEN") { next.push(a); continue; }
      if (r.status === "EXPIRED") continue;
      const risk = Math.abs(a.entry - a.stop);
      const entryFee = (a.limit ? MAKER : TAKER) * a.entry;
      const exitFee = r.status === "WIN" ? MAKER * a.tp : (TAKER + (r.status === "LOSS" ? SLIP : 0)) * (r.exitPrice ?? a.stop);
      // Funding for every settlement while open: longs pay positive rates, shorts receive them.
      let fundingCost = 0;
      const dv = data.get(a.sym)!.dv;
      if (dv && r.filledAt !== null) {
        const closedAt = r.closedAt ?? t;
        for (let q = idxAt(dv.ft, r.filledAt) + 1; q < dv.ft.length && dv.ft[q] <= closedAt; q++) fundingCost += (a.side === "LONG" ? 1 : -1) * dv.fr[q] * a.entry;
      }
      trades.push({ sym: a.sym, side: a.side, signalAt: a.signalAt, status: r.status, r: r.resultR ?? 0, feeR: (entryFee + exitFee + fundingCost) / risk, closedAt: r.closedAt ?? t });
    }
    active = next;
    const busy = new Set(active.map(a => a.sym));
    const sideCount = (s: Side) => active.filter(a => a.side === s).length;
    for (const sym of syms) {
      if (busy.has(sym)) continue;
      const d = data.get(sym)!;
      const i1 = lastClosed(d.h1, t); if (i1 < 210 || d.h1.closeAt[i1] !== t) continue;
      if (v.daily && t % DAY !== 0) continue;
      const ctx: Ctx = { sym, t, m15: d.m15, h1: d.h1, h4: d.h4, d1: d.d1, i1, i4: lastClosed(d.h4, t), id: lastClosed(d.d1, t), dv: d.dv };
      const c = v.gen(ctx);
      if (!c || !(Math.abs(c.entry - c.stop) > 0) || sideCount(c.side) >= 2) continue;
      active.push({ ...c, sym, signalAt: t });
    }
  }
  return trades;
}

function stats(trades: Trade[]) {
  const n = trades.length;
  const net = trades.map(x => x.r - x.feeR);
  const gross = trades.reduce((s, x) => s + x.r, 0), netSum = net.reduce((a, b) => a + b, 0);
  const pos = net.filter(x => x > 0).reduce((a, b) => a + b, 0), neg = -net.filter(x => x < 0).reduce((a, b) => a + b, 0);
  let peak = 0, eq = 0, dd = 0;
  for (const x of [...trades].sort((a, b) => a.closedAt - b.closedAt)) { eq += x.r - x.feeR; peak = Math.max(peak, eq); dd = Math.min(dd, eq - peak); }
  return {
    trades: n, winRate: n ? trades.filter(x => x.status === "WIN").length / n : 0,
    avgR: n ? gross / n : 0, avgNetR: n ? netSum / n : 0, netR: netSum, avgFeeR: n ? trades.reduce((s, x) => s + x.feeR, 0) / n : 0,
    pf: neg ? pos / neg : pos > 0 ? 99 : 0, maxDD: dd,
  };
}

function load() {
  const data = new Map<string, { m15: C[]; h1: Series; h4: Series; d1: Series }>();
  let end = Infinity;
  for (const sym of SCAN_SYMBOLS) {
    const m15 = JSON.parse(readFileSync(`${DIR}/${sym}.json`, "utf8")) as C[];
    let dv: Deriv | undefined;
    if (existsSync(`${DIR}/${sym}-funding.json`) && existsSync(`${DIR}/${sym}-oi.json`)) {
      const f = JSON.parse(readFileSync(`${DIR}/${sym}-funding.json`, "utf8")) as [number, number][];
      const o = JSON.parse(readFileSync(`${DIR}/${sym}-oi.json`, "utf8")) as [number, number][];
      const fr = f.map(x => x[1]);
      dv = { ft: f.map(x => x[0]), fr, fz: zScores(fr, 90), ot: o.map(x => x[0]), ov: o.map(x => x[1]) };
    }
    data.set(sym, { m15, h1: series(aggregate(m15, H), H), h4: series(aggregate(m15, 4 * H), 4 * H), d1: series(aggregate(m15, DAY), DAY), dv });
    end = Math.min(end, m15.at(-1)!.t);
  }
  return { data, end: Math.floor(end / H) * H - 3 * DAY }; // keep 3 days so late trades can resolve
}

const fmt = (s: ReturnType<typeof stats>) =>
  `n=${s.trades} win=${(s.winRate * 100).toFixed(1)}% avgR=${s.avgR.toFixed(3)} fee=${s.avgFeeR.toFixed(3)} avgNet=${s.avgNetR.toFixed(3)} net=${s.netR.toFixed(1)}R PF=${s.pf.toFixed(2)} DD=${s.maxDD.toFixed(1)}R`;

async function main() {
  const [cmd, arg] = process.argv.slice(2);
  mkdirSync(DIR, { recursive: true });
  if (cmd === "fetch") { for (const s of SCAN_SYMBOLS) await fetchSymbol(s); return; }
  if (cmd === "fetch-deriv") { for (const s of SCAN_SYMBOLS) await fetchDeriv(s); return; }
  const { data, end } = load();
  DATA = data;
  const split = { train: [end - 360 * DAY, end - 180 * DAY], validation: [end - 180 * DAY, end - 90 * DAY], holdout: [end - 90 * DAY, end] } as const;
  console.log(`data end ${new Date(end).toISOString()} | train ${new Date(split.train[0]).toISOString().slice(0, 10)}..${new Date(split.train[1]).toISOString().slice(0, 10)} | validation ..${new Date(split.validation[1]).toISOString().slice(0, 10)} | holdout ..${new Date(end).toISOString().slice(0, 10)}`);

  if (cmd === "run") {
    for (const v of VARIANTS.filter(v => arg === "all" || arg.split(",").includes(v.family))) {
      const tr = stats(simulate(v, data, ...split.train));
      const va = stats(simulate(v, data, ...split.validation));
      const pass = ["F", "O", "L"].includes(v.family)
        ? tr.trades >= 60 && tr.avgNetR > 0 && tr.pf > 1.15 && va.trades >= 30 && va.avgNetR > 0
        : v.family === "D"
        ? tr.trades >= 40 && tr.avgNetR > 0 && tr.pf > 1.2 && va.trades >= 25 && va.avgNetR > 0
        : tr.trades >= 100 && tr.avgNetR > 0 && tr.pf > 1.1 && va.avgNetR > 0;
      console.log(`RESULT|${v.name}|TRAIN ${fmt(tr)}|VALID ${fmt(va)}|${pass ? "PASS" : "fail"}`);
    }
    return;
  }
  if (cmd === "holdout") {
    const v = VARIANTS.find(v => v.name.startsWith(arg));
    if (!v) throw new Error("unknown variant " + arg);
    const ho = simulate(v, data, ...split.holdout);
    console.log(`HOLDOUT|${v.name}|${fmt(stats(ho))}`);
    const byMonth = new Map<string, Trade[]>();
    for (const x of ho) { const k = new Date(x.signalAt).toISOString().slice(0, 7); byMonth.set(k, [...(byMonth.get(k) ?? []), x]); }
    for (const [k, xs] of byMonth) console.log(`  ${k} ${fmt(stats(xs))}`);
    return;
  }
  throw new Error("usage: fetch | fetch-deriv | run <A|B|C|D|F|O|L|all> | holdout <variant prefix>");
}

main().catch(e => { console.error(e); process.exit(1); });
