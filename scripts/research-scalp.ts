/**
 * Short-timeframe (1m / 5m / 15m) rule research with train / validation / holdout.
 *   ./scripts/research-scalp.sh fetch <1|5> <days> <symbols,comma>   # cache candles
 *   ./scripts/research-scalp.sh run <1|5|15>                            # all variants, train + validation
 *   ./scripts/research-scalp.sh holdout <1|5|15> <variant prefix>      # one finalist only
 *
 * Splits (fractions of the cached history, by signal time):
 *   train = oldest 50%, validation = next 25%, holdout = newest 25% (never used to choose).
 * Pass rule (fixed before running): train >= 300 trades, avg net R > 0, PF > 1.1;
 * validation >= 150 trades, avg net R > 0.
 *
 * Execution model (conservative):
 * - decisions at bar close; entries are LIMIT orders (maker 0.02%) valid for
 *   `entryBars` bars, except momentum variants that enter at market (taker 0.055%);
 * - take-profit is a resting limit (maker); stop is a market order (taker) plus
 *   slippage (0.02% on 5m/15m, 0.03% on 1m); timeout exits at close (taker);
 * - if stop and target are both inside one bar, it is a LOSS; in the bar that fills
 *   the entry only the stop is checked;
 * - one open position per symbol. Funding ignored.
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import { getBybitKlines } from "@/lib/market-data/bybit";

const DIR = process.env.HA_RESEARCH_DIR ?? "/tmp/ha-research";
const MIN = 60_000, H = 3_600_000, DAY = 86_400_000;
const TAKER = 0.00055, MAKER = 0.0002;
type C = { t: number; o: number; h: number; l: number; c: number; v: number };
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function fetchTf(symbol: string, interval: string, days: number) {
  const file = `${DIR}/${symbol}-${interval}m.json`;
  if (existsSync(file)) return;
  const out = new Map<number, C>();
  const from = Date.now() - days * DAY;
  let end: number | undefined;
  for (let page = 0; page < 400; page++) {
    let rows;
    for (let attempt = 0; ; attempt++) {
      try { await sleep(120); rows = await getBybitKlines(symbol, interval, 1000, end); break; }
      catch (e) { if (attempt > 6) throw e; await sleep(1500 * (attempt + 1)); }
    }
    if (!rows.length) break;
    for (const r of rows) out.set(r.openTime, { t: r.openTime, o: +r.open, h: +r.high, l: +r.low, c: +r.close, v: +r.volume });
    const oldest = Math.min(...rows.map(r => r.openTime));
    if (oldest <= from) break;
    end = oldest - 1;
  }
  const rows = [...out.values()].filter(r => r.t >= from).sort((a, b) => a.t - b.t);
  writeFileSync(file, JSON.stringify(rows));
  console.log(`${symbol} ${interval}m: ${rows.length} candles from ${new Date(rows[0].t).toISOString()}`);
}

function aggregate(rows: C[], from: number, to: number): C[] {
  const out: C[] = []; const need = to / from; let cur: C | null = null, n = 0;
  for (const r of rows) {
    const b = Math.floor(r.t / to) * to;
    if (!cur || cur.t !== b) { if (cur && n === need) out.push(cur); cur = { ...r, t: b }; n = 1; }
    else { cur.h = Math.max(cur.h, r.h); cur.l = Math.min(cur.l, r.l); cur.c = r.c; cur.v += r.v; n++; }
  }
  if (cur && n === need) out.push(cur);
  return out;
}

// ---------- indicators ----------
const ema = (v: number[], p: number) => { const k = 2 / (p + 1), o: number[] = []; v.forEach((x, i) => o.push(i ? x * k + o[i - 1] * (1 - k) : x)); return o; };
function sma(v: number[], p: number) { const o: number[] = []; let s = 0; v.forEach((x, i) => { s += x; if (i >= p) s -= v[i - p]; o.push(i >= p - 1 ? s / p : NaN); }); return o; }
function std(v: number[], p: number, m: number[]) { return v.map((_, i) => { if (i < p - 1) return NaN; let s = 0; for (let j = i - p + 1; j <= i; j++) s += (v[j] - m[i]) ** 2; return Math.sqrt(s / p); }); }
function atr(c: C[], p = 14) { const o: number[] = []; c.forEach((x, i) => { const tr = i ? Math.max(x.h - x.l, Math.abs(x.h - c[i - 1].c), Math.abs(x.l - c[i - 1].c)) : x.h - x.l; o.push(i < p ? (i ? (o[i - 1] * i + tr) / (i + 1) : tr) : (o[i - 1] * (p - 1) + tr) / p); }); return o; }
function rsi(c: C[], p = 14) { const o = [50]; let g = 0, l = 0; for (let i = 1; i < c.length; i++) { const d = c[i].c - c[i - 1].c; if (i <= p) { g += Math.max(d, 0); l += Math.max(-d, 0); o.push(50); if (i === p) { g /= p; l /= p; } continue; } g = (g * (p - 1) + Math.max(d, 0)) / p; l = (l * (p - 1) + Math.max(-d, 0)) / p; o.push(l === 0 ? 100 : 100 - 100 / (1 + g / l)); } return o; }

type Ind = { c: C[]; mid: number[]; up: number[]; lo: number[]; atr: number[]; rsi: number[]; volAvg: number[]; vwapDay: number[]; hh20: number[]; ll20: number[];
  /** 1h context aligned to each base bar (last closed hour): EMA50 and its slope over 5 hours. */
  h1Ema: number[]; h1Slope: number[] };
function indicators(c: C[], tfMs: number): Ind {
  const cl = c.map(x => x.c), mid = sma(cl, 20), sd = std(cl, 20, mid);
  const vol = c.map(x => x.v), volAvg = sma(vol, 20);
  const vwapDay: number[] = []; let day = -1, pv = 0, vv = 0;
  for (const x of c) { const d = Math.floor(x.t / DAY); if (d !== day) { day = d; pv = 0; vv = 0; } const tp = (x.h + x.l + x.c) / 3; pv += tp * x.v; vv += x.v; vwapDay.push(vv ? pv / vv : x.c); }
  const hh20 = c.map((_, i) => i < 20 ? NaN : Math.max(...c.slice(i - 20, i).map(k => k.h)));
  const ll20 = c.map((_, i) => i < 20 ? NaN : Math.min(...c.slice(i - 20, i).map(k => k.l)));
  const h1 = aggregate(c, tfMs, H), h1e = ema(h1.map(x => x.c), 50);
  const h1Close = h1.map(x => x.t + H);
  const h1Ema: number[] = [], h1Slope: number[] = []; let j = -1;
  for (const x of c) {
    const close = x.t + tfMs;
    while (j + 1 < h1Close.length && h1Close[j + 1] <= close) j++;
    h1Ema.push(j >= 55 ? h1e[j] : NaN); h1Slope.push(j >= 55 ? (h1e[j] - h1e[j - 5]) / h1e[j] : NaN);
  }
  return { c, mid, up: mid.map((m, i) => m + 2.5 * sd[i]), lo: mid.map((m, i) => m - 2.5 * sd[i]), atr: atr(c), rsi: rsi(c), volAvg, vwapDay, hh20, ll20, h1Ema, h1Slope };
}

// ---------- rules ----------
type Side = "LONG" | "SHORT";
type Order = { side: Side; entry: number; stop: number; tp: number; limit: boolean; entryBars: number; maxBars: number };
type Rule = { name: string; gen: (x: Ind, i: number) => Order | null };
const minStop = (price: number, pct: number, a: number, k: number) => Math.max(price * pct, a * k);

// E: Bollinger mean reversion when the 1h trend is flat. Limit at the band, TP at the mid band.
function meanRev(x: Ind, i: number, flat: number, stopPct: number): Order | null {
  if (!(Math.abs(x.h1Slope[i]) < flat) || Number.isNaN(x.up[i])) return null;
  const k = x.c[i], a = x.atr[i];
  if (k.c < x.lo[i] && x.rsi[i] < 25) { const e = k.c, s = e - minStop(e, stopPct, a, 1.5); return x.mid[i] - e > (e - s) * 0.8 ? { side: "LONG", entry: e, stop: s, tp: x.mid[i], limit: true, entryBars: 2, maxBars: 24 } : null; }
  if (k.c > x.up[i] && x.rsi[i] > 75) { const e = k.c, s = e + minStop(e, stopPct, a, 1.5); return e - x.mid[i] > (s - e) * 0.8 ? { side: "SHORT", entry: e, stop: s, tp: x.mid[i], limit: true, entryBars: 2, maxBars: 24 } : null; }
  return null;
}
// F: 20-bar breakout with volume, in the 1h trend direction, market entry.
function momentum(x: Ind, i: number, stopPct: number, tpR: number): Order | null {
  const k = x.c[i], a = x.atr[i], slope = x.h1Slope[i];
  if (Number.isNaN(x.hh20[i]) || Number.isNaN(slope) || !(k.v > 2 * x.volAvg[i])) return null;
  if (slope > 0 && k.c > x.h1Ema[i] && k.c > x.hh20[i]) { const d = minStop(k.c, stopPct, a, 1.5); return { side: "LONG", entry: k.c, stop: k.c - d, tp: k.c + tpR * d, limit: false, entryBars: 1, maxBars: 36 }; }
  if (slope < 0 && k.c < x.h1Ema[i] && k.c < x.ll20[i]) { const d = minStop(k.c, stopPct, a, 1.5); return { side: "SHORT", entry: k.c, stop: k.c + d, tp: k.c - tpR * d, limit: false, entryBars: 1, maxBars: 36 }; }
  return null;
}
// G: pullback to the day's VWAP inside a 1h trend, limit entry at VWAP.
function vwapPullback(x: Ind, i: number, stopPct: number, tpR: number): Order | null {
  const k = x.c[i], a = x.atr[i], slope = x.h1Slope[i], v = x.vwapDay[i];
  if (Number.isNaN(slope) || i < 30) return null;
  if (slope > 0.002 && k.c > x.h1Ema[i] && k.l > v && k.l - v < 0.5 * a) { const d = minStop(v, stopPct, a, 1.5); return { side: "LONG", entry: v, stop: v - d, tp: v + tpR * d, limit: true, entryBars: 3, maxBars: 36 }; }
  if (slope < -0.002 && k.c < x.h1Ema[i] && k.h < v && v - k.h < 0.5 * a) { const d = minStop(v, stopPct, a, 1.5); return { side: "SHORT", entry: v, stop: v + d, tp: v - tpR * d, limit: true, entryBars: 3, maxBars: 36 }; }
  return null;
}

const RULES: Rule[] = [
  { name: "E1 bollinger revert, flat 1h, stop>=0.4%", gen: (x, i) => meanRev(x, i, 0.003, 0.004) },
  { name: "E2 bollinger revert, flat 1h, stop>=0.7%", gen: (x, i) => meanRev(x, i, 0.003, 0.007) },
  { name: "F1 volume breakout with 1h trend, stop>=0.5%, 1.5R", gen: (x, i) => momentum(x, i, 0.005, 1.5) },
  { name: "F2 volume breakout with 1h trend, stop>=0.8%, 2R", gen: (x, i) => momentum(x, i, 0.008, 2) },
  { name: "G1 vwap pullback in 1h trend, stop>=0.4%, 1.5R", gen: (x, i) => vwapPullback(x, i, 0.004, 1.5) },
  { name: "G2 vwap pullback in 1h trend, stop>=0.7%, 2R", gen: (x, i) => vwapPullback(x, i, 0.007, 2) },
];

// ---------- simulation ----------
type Trade = { status: "WIN" | "LOSS" | "TIMEOUT"; r: number; feeR: number; at: number; closedAt: number };
function simulate(x: Ind, rule: Rule, from: number, to: number, slip: number): Trade[] {
  const out: Trade[] = [];
  let i = x.c.findIndex(k => k.t >= from);
  if (i < 60) i = 60;
  while (i < x.c.length && x.c[i].t < to) {
    const o = rule.gen(x, i);
    if (!o) { i++; continue; }
    const dir = o.side === "LONG" ? 1 : -1, risk = Math.abs(o.entry - o.stop);
    let j = i + 1, filled = -1;
    for (; j < x.c.length && j <= i + o.entryBars; j++) {
      const k = x.c[j];
      if (o.limit ? (k.l <= o.entry && o.entry <= k.h) : true) { filled = j; break; }
    }
    if (filled < 0) { i = j; continue; }
    const entryPx = o.limit ? o.entry : x.c[filled].o; // market fills at next open
    const stop = entryPx - dir * risk, tp = entryPx + dir * Math.abs(o.tp - o.entry);
    let status: Trade["status"] | null = null, exit = 0, k = filled;
    for (; k < x.c.length; k++) {
      const b = x.c[k];
      const sHit = dir > 0 ? b.l <= stop : b.h >= stop, tHit = dir > 0 ? b.h >= tp : b.l <= tp;
      if (sHit) { status = "LOSS"; exit = stop; break; }
      if (k > filled && tHit) { status = "WIN"; exit = tp; break; }
      if (k - filled >= o.maxBars) { status = "TIMEOUT"; exit = b.c; break; }
    }
    if (!status) break;
    const r = ((exit - entryPx) * dir) / risk;
    const fee = (o.limit ? MAKER : TAKER) * entryPx + (status === "WIN" ? MAKER * exit : (TAKER + (status === "LOSS" ? slip : 0)) * exit);
    out.push({ status, r, feeR: fee / risk, at: x.c[i].t, closedAt: x.c[k].t });
    i = k + 1;
  }
  return out;
}
function stats(t: Trade[]) {
  const n = t.length, net = t.map(x => x.r - x.feeR), sum = net.reduce((a, b) => a + b, 0);
  const pos = net.filter(v => v > 0).reduce((a, b) => a + b, 0), neg = -net.filter(v => v < 0).reduce((a, b) => a + b, 0);
  let peak = 0, eq = 0, dd = 0; for (const v of [...t].sort((a, b) => a.closedAt - b.closedAt).map(x => x.r - x.feeR)) { eq += v; peak = Math.max(peak, eq); dd = Math.min(dd, eq - peak); }
  return { n, win: n ? t.filter(x => x.status === "WIN").length / n : 0, avgR: n ? t.reduce((s, x) => s + x.r, 0) / n : 0, fee: n ? t.reduce((s, x) => s + x.feeR, 0) / n : 0, avgNet: n ? sum / n : 0, net: sum, pf: neg ? pos / neg : 0, dd };
}
const fmt = (s: ReturnType<typeof stats>) => `n=${s.n} win=${(s.win * 100).toFixed(1)}% avgR=${s.avgR.toFixed(3)} fee=${s.fee.toFixed(3)} avgNet=${s.avgNet.toFixed(3)} net=${s.net.toFixed(1)}R PF=${s.pf.toFixed(2)} DD=${s.dd.toFixed(1)}R`;

function loadTf(tf: string): Map<string, Ind> {
  const m = new Map<string, Ind>();
  for (const f of readdirSync(DIR)) {
    if (tf === "15") { if (!/^[A-Z]+USDT\.json$/.test(f)) continue; }
    else if (!f.endsWith(`-${tf}m.json`)) continue;
    const sym = f.split(/[-.]/)[0];
    const rows = JSON.parse(readFileSync(`${DIR}/${f}`, "utf8")) as C[];
    const cut = tf === "15" ? rows.filter(r => r.t >= Date.now() - 180 * DAY) : rows; // 15m: last 180d like 5m
    m.set(sym, indicators(cut, Number(tf) * MIN));
  }
  return m;
}

async function main() {
  const [cmd, a1, a2, a3] = process.argv.slice(2);
  mkdirSync(DIR, { recursive: true });
  if (cmd === "fetch") { for (const s of a3.split(",")) await fetchTf(s, a1, Number(a2)); return; }
  const tf = a1, data = loadTf(tf), slip = tf === "1" ? 0.0003 : 0.0002;
  const start = Math.max(...[...data.values()].map(x => x.c[60].t)), end = Math.min(...[...data.values()].map(x => x.c.at(-1)!.t)) - DAY;
  const span = end - start, tTrain = start + span * 0.5, tValid = start + span * 0.75;
  console.log(`${tf}m: ${data.size} symbols | train ${new Date(start).toISOString().slice(0, 10)}..${new Date(tTrain).toISOString().slice(0, 10)} | valid ..${new Date(tValid).toISOString().slice(0, 10)} | holdout ..${new Date(end).toISOString().slice(0, 10)}`);
  const run = (rule: Rule, from: number, to: number) => [...data.values()].flatMap(x => simulate(x, rule, from, to, slip));
  if (cmd === "run") {
    for (const rule of RULES) {
      const tr = stats(run(rule, start, tTrain)), va = stats(run(rule, tTrain, tValid));
      const pass = tr.n >= 300 && tr.avgNet > 0 && tr.pf > 1.1 && va.n >= 150 && va.avgNet > 0;
      console.log(`RESULT|${tf}m ${rule.name}|TRAIN ${fmt(tr)}|VALID ${fmt(va)}|${pass ? "PASS" : "fail"}`);
    }
    return;
  }
  if (cmd === "holdout") {
    const rule = RULES.find(r => r.name.startsWith(a2)); if (!rule) throw new Error("unknown rule");
    console.log(`HOLDOUT|${tf}m ${rule.name}|${fmt(stats(run(rule, tValid, end)))}`);
    return;
  }
  throw new Error("usage: fetch <1|5> <days> <symbols> | run <1|5|15> | holdout <tf> <prefix>");
}
main().catch(e => { console.error(e); process.exit(1); });
