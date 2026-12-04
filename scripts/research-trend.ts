/**
 * Round 5 rule research: trend following, volatility breakout, weekly momentum and
 * the funding fade on a wide universe and ~6 years of Bybit USDT perpetual data.
 *
 *   node --experimental-strip-types scripts/research-trend.ts fetch        # 1h candles + funding (cached)
 *   node --experimental-strip-types scripts/research-trend.ts run          # train + validation, all variants
 *   node --experimental-strip-types scripts/research-trend.ts holdout <id>  # ONE pre-chosen finalist
 *
 * Self-contained (no project imports) so it runs with plain Node 22+.
 *
 * Why this round differs from rounds 1-4
 * - Literature: time-series momentum is the best-documented crypto effect, and its
 *   profits come from a few large trends. Rounds 1-4 used fixed 1.5-3R targets, which
 *   cut exactly those trades. Here most variants exit on a trailing stop or channel.
 * - Sample size: 30 symbols x ~6 years instead of 12 x 1 year.
 *
 * Splits by signal time (fixed before running):
 *   train      2021-01-01 .. 2024-01-01  (bull, bear and recovery)
 *   validation 2024-01-01 .. 2025-07-01
 *   holdout    2025-07-01 .. data end    (opened once, for at most two finalists)
 *
 * Pre-registered pass rule (11 variants are tested, so the bar is higher than before):
 *   train n >= 150, avg net R > 0.05, PF > 1.2;
 *   validation n >= 75, avg net R > 0, PF > 1.1;
 *   train+validation t-statistic of net R >= 2.5.
 * Holdout: avg net R > 0 and PF > 1.1, otherwise the rule is rejected.
 *
 * Execution model (conservative):
 * - decisions on closed bars only; entries at the NEXT 1h bar open + 0.02% slippage, taker;
 * - stops are checked on 1h bars; a gap through the stop fills at the bar open;
 *   stop exits pay taker + 0.02% slippage; close-based exits pay taker;
 *   limit take-profits (T6) pay maker;
 * - funding: every settlement while a position is open is charged/credited;
 * - one position per symbol per variant, max 5 open per side;
 * - R = price move / initial risk. Survivorship: the universe is today's large caps,
 *   which flatters long trades; delisted coins (LUNA, FTT) are missing.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const API = "https://api.bybit.id";
const DIR = process.env.HA_DIR ?? "/tmp/r5";
const H = 3_600_000, H4 = 4 * H, DAY = 86_400_000, WEEK = 7 * DAY;
const DATA_START = Date.UTC(2020, 5, 1);
const TRAIN = [Date.UTC(2021, 0, 1), Date.UTC(2024, 0, 1)] as const;
const VALID = [Date.UTC(2024, 0, 1), Date.UTC(2025, 6, 1)] as const;
const TAKER = 0.00055, MAKER = 0.0002, SLIP = 0.0002;
const MAX_PER_SIDE = 5;

export const UNIVERSE = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "BNBUSDT", "DOGEUSDT", "ADAUSDT", "AVAXUSDT",
  "LINKUSDT", "LTCUSDT", "DOTUSDT", "TRXUSDT", "BCHUSDT", "ETCUSDT", "ATOMUSDT", "NEARUSDT", "FILUSDT", "UNIUSDT",
  "AAVEUSDT", "XLMUSDT", "HBARUSDT", "ALGOUSDT", "ICPUSDT", "INJUSDT", "OPUSDT", "APTUSDT", "ARBUSDT", "SUIUSDT",
  "SANDUSDT", "TONUSDT"];

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

// ---------------- data ----------------
async function getJson(url: string): Promise<Record<string, unknown>> {
  for (let attempt = 0; ; attempt++) {
    try {
      await sleep(120);
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      const j = await res.json() as { retCode: number; retMsg: string; result: Record<string, unknown> };
      if (j.retCode !== 0) throw new Error(j.retMsg);
      return j.result;
    } catch (e) { if (attempt > 6) throw e; await sleep(1500 * (attempt + 1)); }
  }
}
async function fetchSymbol(sym: string) {
  const kFile = `${DIR}/${sym}-1h.json`;
  if (!existsSync(kFile)) {
    const out = new Map<number, number[]>();
    let end = Date.now();
    for (let page = 0; page < 80; page++) {
      const r = await getJson(`${API}/v5/market/kline?category=linear&symbol=${sym}&interval=60&limit=1000&end=${end}`);
      const list = (r.list as string[][]) ?? [];
      if (!list.length) break;
      for (const x of list) out.set(+x[0], [+x[0], +x[1], +x[2], +x[3], +x[4]]);
      const oldest = Math.min(...list.map(x => +x[0]));
      if (oldest <= DATA_START || list.length < 1000) break;
      end = oldest - 1;
    }
    const rows = [...out.values()].filter(x => x[0] >= DATA_START).sort((a, b) => a[0] - b[0]);
    writeFileSync(kFile, JSON.stringify(rows));
    console.log(`${sym} 1h: ${rows.length} from ${rows.length ? new Date(rows[0][0]).toISOString().slice(0, 10) : "-"}`);
  }
  const fFile = `${DIR}/${sym}-funding.json`;
  if (!existsSync(fFile)) {
    const out = new Map<number, number>();
    let end = Date.now();
    for (let page = 0; page < 60; page++) {
      const r = await getJson(`${API}/v5/market/funding/history?category=linear&symbol=${sym}&limit=200&endTime=${end}`);
      const list = (r.list as { fundingRate: string; fundingRateTimestamp: string }[]) ?? [];
      if (!list.length) break;
      for (const x of list) out.set(+x.fundingRateTimestamp, +x.fundingRate);
      const oldest = Math.min(...list.map(x => +x.fundingRateTimestamp));
      if (oldest <= DATA_START) break;
      end = oldest - 1;
    }
    const rows = [...out.entries()].sort((a, b) => a[0] - b[0]);
    writeFileSync(fFile, JSON.stringify(rows));
    console.log(`${sym} funding: ${rows.length}`);
  }
}

// ---------------- series ----------------
type Bars = { t: number[]; o: number[]; h: number[]; l: number[]; c: number[] };
type Tf = Bars & { ms: number; closeAt: number[]; ema20: number[]; ema50: number[]; ema100: number[]; ema200: number[]; atr: number[] };
type Sym = { sym: string; h1: Bars; h4: Tf; d1: Tf; ft: number[]; fr: number[]; fz: number[]; h4ema20: number[] };

function ema(v: number[], p: number) { const k = 2 / (p + 1), o: number[] = []; for (let i = 0; i < v.length; i++) o.push(i ? v[i] * k + o[i - 1] * (1 - k) : v[i]); return o; }
function atr(b: Bars, p = 14) {
  const o: number[] = [];
  for (let i = 0; i < b.c.length; i++) {
    const tr = i ? Math.max(b.h[i] - b.l[i], Math.abs(b.h[i] - b.c[i - 1]), Math.abs(b.l[i] - b.c[i - 1])) : b.h[i] - b.l[i];
    o.push(i < p ? (i ? (o[i - 1] * i + tr) / (i + 1) : tr) : (o[i - 1] * (p - 1) + tr) / p);
  }
  return o;
}
function aggregate(b: Bars, ms: number): Bars {
  const out: Bars = { t: [], o: [], h: [], l: [], c: [] };
  const need = ms / H;
  let n = 0;
  for (let i = 0; i < b.t.length; i++) {
    const bucket = Math.floor(b.t[i] / ms) * ms, last = out.t.length - 1;
    if (last < 0 || out.t[last] !== bucket) {
      if (last >= 0 && n !== need) { out.t.pop(); out.o.pop(); out.h.pop(); out.l.pop(); out.c.pop(); } // drop incomplete
      out.t.push(bucket); out.o.push(b.o[i]); out.h.push(b.h[i]); out.l.push(b.l[i]); out.c.push(b.c[i]); n = 1;
    } else { out.h[last] = Math.max(out.h[last], b.h[i]); out.l[last] = Math.min(out.l[last], b.l[i]); out.c[last] = b.c[i]; n++; }
  }
  if (n !== need && out.t.length) { out.t.pop(); out.o.pop(); out.h.pop(); out.l.pop(); out.c.pop(); }
  return out;
}
function tf(b: Bars, ms: number): Tf {
  return { ...b, ms, closeAt: b.t.map(t => t + ms), ema20: ema(b.c, 20), ema50: ema(b.c, 50), ema100: ema(b.c, 100), ema200: ema(b.c, 200), atr: atr(b) };
}
/** Index of the last element <= t in a sorted array (-1 if none). */
function idxLE(a: number[], t: number) { let lo = 0, hi = a.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (a[m] <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; }
function zScores(v: number[], look: number) {
  const o: number[] = [];
  for (let i = 0; i < v.length; i++) {
    if (i < look) { o.push(NaN); continue; }
    let m = 0; for (let j = i - look; j < i; j++) m += v[j]; m /= look;
    let s = 0; for (let j = i - look; j < i; j++) s += (v[j] - m) ** 2; s = Math.sqrt(s / look);
    o.push(s > 0 ? (v[i] - m) / s : 0);
  }
  return o;
}
function load(): Map<string, Sym> {
  const data = new Map<string, Sym>();
  for (const sym of UNIVERSE) {
    const kFile = `${DIR}/${sym}-1h.json`;
    if (!existsSync(kFile)) continue;
    const rows = JSON.parse(readFileSync(kFile, "utf8")) as number[][];
    if (rows.length < 24 * 260) continue;
    const h1: Bars = { t: rows.map(r => r[0]), o: rows.map(r => r[1]), h: rows.map(r => r[2]), l: rows.map(r => r[3]), c: rows.map(r => r[4]) };
    const f = existsSync(`${DIR}/${sym}-funding.json`) ? JSON.parse(readFileSync(`${DIR}/${sym}-funding.json`, "utf8")) as [number, number][] : [];
    const h4 = tf(aggregate(h1, H4), H4);
    data.set(sym, { sym, h1, h4, d1: tf(aggregate(h1, DAY), DAY), ft: f.map(x => x[0]), fr: f.map(x => x[1]), fz: zScores(f.map(x => x[1]), 90), h4ema20: ema(h1.c, 20) });
  }
  return data;
}

// ---------------- variants ----------------
type Side = "LONG" | "SHORT";
type Exit =
  | { kind: "channel"; look: number }                 // daily close beyond the opposite N-day channel
  | { kind: "chandelier"; mult: number; tf: "d1" | "h4" } // stop trails extreme since entry - mult x ATR
  | { kind: "time"; until: "day" | "week" }           // exit at the next daily / weekly boundary close
  | { kind: "target"; r: number; maxHold: number };   // fixed target, time exit after maxHold hours
type Cand = { side: Side; stopDist: number; exit: Exit; halfAtR?: number; trigger?: number; dayOpen?: number };
type Ctx = { s: Sym; t: number; id: number; i4: number; i1: number; btc: Sym | undefined; all: Map<string, Sym> };
type Variant = { id: string; name: string; every: number; gen: (x: Ctx) => Cand | null; rank?: (data: Map<string, Sym>, t: number) => Map<string, Side> };

const channel = (b: Tf, i: number, look: number) => {
  let hh = -Infinity, ll = Infinity;
  for (let j = Math.max(0, i - look); j < i; j++) { hh = Math.max(hh, b.h[j]); ll = Math.min(ll, b.l[j]); }
  return { hh, ll };
};
const btcRegime = (x: Ctx): Side | null => {
  if (!x.btc) return null;
  const i = idxLE(x.btc.d1.closeAt, x.t); if (i < 60) return null;
  return x.btc.d1.c[i] > x.btc.d1.ema50[i] ? "LONG" : "SHORT";
};
function dailyBreakout(x: Ctx, opts: { longOnly?: boolean; regime?: boolean }): Side | null {
  const d = x.s.d1, i = x.id; if (i < 210) return null;
  const { hh, ll } = channel(d, i, 20), c = d.c[i];
  const side: Side | null = c > hh ? "LONG" : c < ll ? "SHORT" : null;
  if (!side || (opts.longOnly && side === "SHORT")) return null;
  if (opts.regime) {
    if (btcRegime(x) !== side) return null;
    if (side === "LONG" ? c < d.ema200[i] : c > d.ema200[i]) return null;
  }
  return side;
}
const sideIf = (s: Side | null, c: Omit<Cand, "side">): Cand | null => s ? { side: s, ...c } : null;

// Variant ids are frozen: results in the docs refer to them.
export const VARIANTS: Variant[] = [
  { id: "T1", name: "Turtle: 20d breakout, exit 10d channel, stop 2 ATR", every: DAY,
    gen: x => sideIf(dailyBreakout(x, {}), { stopDist: 2 * x.s.d1.atr[x.id], exit: { kind: "channel", look: 10 } }) },
  { id: "T2", name: "T1 long-only", every: DAY,
    gen: x => sideIf(dailyBreakout(x, { longOnly: true }), { stopDist: 2 * x.s.d1.atr[x.id], exit: { kind: "channel", look: 10 } }) },
  { id: "T3", name: "20d breakout, chandelier 3 ATR (daily)", every: DAY,
    gen: x => sideIf(dailyBreakout(x, {}), { stopDist: 3 * x.s.d1.atr[x.id], exit: { kind: "chandelier", mult: 3, tf: "d1" } }) },
  { id: "T4", name: "4h 55-bar breakout, chandelier 3 ATR (4h)", every: H4,
    gen: x => {
      const b = x.s.h4, i = x.i4; if (i < 300) return null;
      const { hh, ll } = channel(b, i, 55), c = b.c[i];
      const side: Side | null = c > hh ? "LONG" : c < ll ? "SHORT" : null;
      return sideIf(side, { stopDist: 3 * b.atr[i], exit: { kind: "chandelier", mult: 3, tf: "h4" } });
    } },
  { id: "T5", name: "T3 + BTC regime + EMA200 filter", every: DAY,
    gen: x => sideIf(dailyBreakout(x, { regime: true }), { stopDist: 3 * x.s.d1.atr[x.id], exit: { kind: "chandelier", mult: 3, tf: "d1" } }) },
  { id: "T6", name: "T5, half off at +2R, rest trails", every: DAY,
    gen: x => sideIf(dailyBreakout(x, { regime: true }), { stopDist: 3 * x.s.d1.atr[x.id], exit: { kind: "chandelier", mult: 3, tf: "d1" }, halfAtR: 2 }) },
  // V: trigger = day open +/- 0.5 x yesterday's range; entry after the first 1h close beyond it.
  { id: "V1", name: "Volatility breakout k=0.5 long-only, prev close > EMA20, exit next day", every: DAY,
    gen: x => {
      const d = x.s.d1, i = x.id; if (i < 30 || d.c[i] <= d.ema20[i]) return null;
      const range = d.h[i] - d.l[i], open = d.c[i]; // next day opens at this close
      return { side: "LONG", stopDist: 0.5 * range, exit: { kind: "time", until: "day" }, trigger: open + 0.5 * range, dayOpen: open };
    } },
  { id: "V2", name: "V1 both sides (short below open - 0.5 range when prev close < EMA20)", every: DAY,
    gen: x => {
      const d = x.s.d1, i = x.id; if (i < 30) return null;
      const range = d.h[i] - d.l[i], open = d.c[i];
      if (d.c[i] > d.ema20[i]) return { side: "LONG", stopDist: 0.5 * range, exit: { kind: "time", until: "day" }, trigger: open + 0.5 * range, dayOpen: open };
      if (d.c[i] < d.ema20[i]) return { side: "SHORT", stopDist: 0.5 * range, exit: { kind: "time", until: "day" }, trigger: open - 0.5 * range, dayOpen: open };
      return null;
    } },
  { id: "X1", name: "Weekly: long top-3 by 28d return (above EMA50), stop 2.5 ATR", every: WEEK,
    rank: (data, t) => weeklyRank(data, t, 3, false), gen: x => ({ side: "LONG", stopDist: 2.5 * x.s.d1.atr[x.id], exit: { kind: "time", until: "week" } }) },
  { id: "X2", name: "Weekly: long top-3 + short bottom-3 by 28d return, stop 2.5 ATR", every: WEEK,
    rank: (data, t) => weeklyRank(data, t, 3, true), gen: x => ({ side: "LONG", stopDist: 2.5 * x.s.d1.atr[x.id], exit: { kind: "time", until: "week" } }) },
  { id: "F1", name: "Funding z>=2 fade on 1h EMA20 cross, stop 1.5 ATR(4h), 2R, 48h", every: H,
    gen: x => {
      const s = x.s, j = idxLE(s.ft, x.t); if (j < 0 || x.i1 < 30 || x.i4 < 20) return null;
      const z = s.fz[j]; if (!Number.isFinite(z)) return null;
      const c = s.h1.c[x.i1], p = s.h1.c[x.i1 - 1], e = s.h4ema20[x.i1], ep = s.h4ema20[x.i1 - 1];
      const dist = 1.5 * s.h4.atr[x.i4], ex: Exit = { kind: "target", r: 2, maxHold: 48 };
      if (z >= 2 && p >= ep && c < e) return { side: "SHORT", stopDist: dist, exit: ex };
      if (z <= -2 && p <= ep && c > e) return { side: "LONG", stopDist: dist, exit: ex };
      return null;
    } },
];
function weeklyRank(data: Map<string, Sym>, t: number, k: number, shorts: boolean) {
  const rows: { sym: string; ret: number; above: boolean }[] = [];
  for (const s of data.values()) {
    const i = idxLE(s.d1.closeAt, t); if (i < 210 || s.d1.closeAt[i] !== t) continue;
    rows.push({ sym: s.sym, ret: s.d1.c[i] / s.d1.c[i - 28] - 1, above: s.d1.c[i] > s.d1.ema50[i] });
  }
  rows.sort((a, b) => b.ret - a.ret);
  const out = new Map<string, Side>();
  for (const r of rows.slice(0, k)) if (r.above) out.set(r.sym, "LONG");
  if (shorts) for (const r of rows.slice(-k)) if (!r.above) out.set(r.sym, "SHORT");
  return out;
}

// ---------------- simulation ----------------
type Trade = { id: string; sym: string; side: Side; signalAt: number; closedAt: number; r: number; feeR: number; fundR: number; reason: string };
type Pos = {
  sym: string; side: Side; signalAt: number; stopDist: number; exit: Exit; halfAtR?: number; trigger?: number; dayOpen?: number;
  entry?: number; filledAt?: number; stop?: number; risk?: number; extreme?: number; halfDone?: boolean; realized: number; fees: number;
  expiresAt?: number; armed?: boolean;
};

export function simulate(v: Variant, data: Map<string, Sym>, from: number, to: number): Trade[] {
  const trades: Trade[] = [];
  const syms = [...data.values()];
  const btc = data.get("BTCUSDT");
  const ptr = new Map<string, number>(syms.map(s => [s.sym, 0]));
  let open: Pos[] = [];
  const close = (p: Pos, s: Sym, at: number, price: number, fee: number, reason: string) => {
    const dir = p.side === "LONG" ? 1 : -1, w = p.halfDone ? 0.5 : 1;
    const r = p.realized + w * dir * (price - p.entry!) / p.risk!;
    const fees = p.fees + w * fee * price;
    let fund = 0;
    for (let q = idxLE(s.ft, p.filledAt!) + 1; q < s.ft.length && s.ft[q] <= at; q++) fund += dir * s.fr[q] * p.entry!;
    trades.push({ id: v.id, sym: p.sym, side: p.side, signalAt: p.signalAt, closedAt: at, r, feeR: fees / p.risk!, fundR: fund / p.risk!, reason });
  };
  const start = Math.ceil(from / H) * H;
  for (let t = start; t < to + 240 * DAY; t += H) {
    const decide = t <= to; // stop opening new trades after `to`, keep managing open ones
    if (!decide && !open.length) break;
    // 1) process the 1h bar [t, t+1h) for every open/pending position
    const keep: Pos[] = [];
    for (const p of open) {
      const s = data.get(p.sym)!;
      let k = ptr.get(p.sym)!;
      while (k < s.h1.t.length && s.h1.t[k] < t) k++;
      ptr.set(p.sym, k);
      if (k >= s.h1.t.length || s.h1.t[k] !== t) { keep.push(p); continue; } // missing bar
      const o = s.h1.o[k], hi = s.h1.h[k], lo = s.h1.l[k], c = s.h1.c[k];
      const long = p.side === "LONG", dir = long ? 1 : -1;
      if (p.entry === undefined) {
        if (p.trigger !== undefined) { // wait for a 1h CLOSE beyond the trigger, then enter at the next open
          if (t >= p.expiresAt!) continue;
          if (!p.armed) {
            const beyond = long ? c >= p.trigger : c <= p.trigger;
            if (beyond && (t + H) % DAY !== 0) p.armed = true; // not on the last bar of the day
            keep.push(p); continue;
          }
          const fill = o * (1 + dir * SLIP);
          p.entry = fill; p.filledAt = t; p.stop = p.dayOpen!; p.risk = Math.abs(fill - p.stop);
          if (!(p.risk > 0) || (long ? fill <= p.stop : fill >= p.stop)) continue;
          p.fees = TAKER * fill; p.extreme = fill;
        } else {
          const fill = o * (1 + dir * SLIP);
          p.entry = fill; p.filledAt = t; p.stop = fill - dir * p.stopDist; p.risk = p.stopDist; p.fees = TAKER * fill; p.extreme = fill;
        }
      }
      // stop (gap fills at open)
      const stopHit = long ? lo <= p.stop! : hi >= p.stop!;
      if (stopHit) {
        const px = long ? Math.min(o, p.stop!) : Math.max(o, p.stop!);
        close(p, s, t + H, px * (1 - dir * SLIP), TAKER, "stop"); continue;
      }
      // half take-profit (resting limit, maker) — checked after the stop (conservative)
      if (p.halfAtR && !p.halfDone) {
        const tp = p.entry! + dir * p.halfAtR * p.risk!;
        if (long ? hi >= tp : lo <= tp) { p.realized += 0.5 * p.halfAtR; p.fees += 0.5 * MAKER * tp; p.halfDone = true; }
      }
      if (p.exit.kind === "target") {
        const tp = p.entry! + dir * p.exit.r * p.risk!;
        if (long ? hi >= tp : lo <= tp) { close(p, s, t + H, tp, MAKER, "target"); continue; }
        if (t + H - p.filledAt! >= p.exit.maxHold * H) { close(p, s, t + H, c, TAKER, "time"); continue; }
      }
      const barEnd = t + H;
      if (p.exit.kind === "time") {
        const boundary = p.exit.until === "day" ? DAY : WEEK;
        if (barEnd % boundary === (p.exit.until === "week" ? 4 * DAY : 0) && barEnd > p.filledAt!) { close(p, s, barEnd, c, TAKER, "time"); continue; }
      }
      if (p.exit.kind === "channel" && barEnd % DAY === 0) {
        const i = idxLE(s.d1.closeAt, barEnd);
        if (i >= 0 && s.d1.closeAt[i] === barEnd && s.d1.t[i] >= p.filledAt!) {
          const { hh, ll } = channel(s.d1, i, p.exit.look);
          if (long ? s.d1.c[i] < ll : s.d1.c[i] > hh) { close(p, s, barEnd, c, TAKER, "channel"); continue; }
        }
      }
      if (p.exit.kind === "chandelier") {
        const b = p.exit.tf === "d1" ? s.d1 : s.h4;
        if (barEnd % b.ms === 0) {
          const i = idxLE(b.closeAt, barEnd);
          if (i >= 0 && b.closeAt[i] === barEnd) {
            p.extreme = long ? Math.max(p.extreme!, b.h[i]) : Math.min(p.extreme!, b.l[i]);
            const trail = p.extreme! - dir * p.exit.mult * b.atr[i];
            p.stop = long ? Math.max(p.stop!, trail) : Math.min(p.stop!, trail);
          }
        }
      }
      keep.push(p);
    }
    open = keep;
    // 2) decisions at the close of this bar
    const at = t + H;
    if (!decide || at < from || at % v.every !== (v.every === WEEK ? 4 * DAY : 0)) continue; // weeks start Monday 00:00 UTC
    const busy = new Set(open.map(p => p.sym));
    const count = (side: Side) => open.filter(p => p.side === side).length;
    const ranked = v.rank?.(data, at);
    for (const s of syms) {
      if (busy.has(s.sym)) continue;
      const i1 = idxLE(s.h1.t, t); if (i1 < 0 || s.h1.t[i1] !== t) continue;
      const ctx: Ctx = { s, t: at, id: idxLE(s.d1.closeAt, at), i4: idxLE(s.h4.closeAt, at), i1, btc, all: data };
      if (v.every >= DAY && (ctx.id < 0 || s.d1.closeAt[ctx.id] !== at)) continue; // daily bar must have just closed
      if (v.every === H4 && (ctx.i4 < 0 || s.h4.closeAt[ctx.i4] !== at)) continue;
      let c: Cand | null;
      if (ranked) { const side = ranked.get(s.sym); if (!side || ctx.id < 0) continue; c = { ...v.gen(ctx)!, side }; }
      else c = v.gen(ctx);
      if (!c || !(c.stopDist > 0) || count(c.side) >= MAX_PER_SIDE) continue;
      open.push({ sym: s.sym, side: c.side, signalAt: at, stopDist: c.stopDist, exit: c.exit, halfAtR: c.halfAtR,
        trigger: c.trigger, dayOpen: c.dayOpen, expiresAt: c.trigger !== undefined ? at + DAY : undefined, realized: 0, fees: 0 });
      busy.add(s.sym);
    }
  }
  // Positions still open when the data runs out are closed at the last available price.
  for (const p of open) {
    if (p.entry === undefined) continue;
    const s = data.get(p.sym)!, k = s.h1.t.length - 1;
    close(p, s, s.h1.t[k] + H, s.h1.c[k], TAKER, "data-end");
  }
  return trades.filter(x => x.signalAt >= from && x.signalAt < to);
}

// ---------------- stats ----------------
export function stats(tr: Trade[]) {
  const n = tr.length;
  const net = tr.map(x => x.r - x.feeR - x.fundR);
  const sum = net.reduce((a, b) => a + b, 0), mean = n ? sum / n : 0;
  const sd = n > 1 ? Math.sqrt(net.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : 0;
  const pos = net.filter(x => x > 0).reduce((a, b) => a + b, 0), neg = -net.filter(x => x < 0).reduce((a, b) => a + b, 0);
  let eq = 0, peak = 0, dd = 0;
  for (const x of [...tr].sort((a, b) => a.closedAt - b.closedAt)) { eq += x.r - x.feeR - x.fundR; peak = Math.max(peak, eq); dd = Math.min(dd, eq - peak); }
  return {
    n, win: n ? tr.filter((_, i) => net[i] > 0).length / n : 0,
    gross: n ? tr.reduce((a, x) => a + x.r, 0) / n : 0, fee: n ? tr.reduce((a, x) => a + x.feeR, 0) / n : 0,
    fund: n ? tr.reduce((a, x) => a + x.fundR, 0) / n : 0, avgNet: mean, net: sum,
    pf: neg ? pos / neg : pos > 0 ? 99 : 0, t: sd > 0 ? mean / sd * Math.sqrt(n) : 0, dd,
    best: n ? Math.max(...net) : 0,
  };
}
const f3 = (v: number) => (v >= 0 ? "+" : "") + v.toFixed(3);
const fmt = (s: ReturnType<typeof stats>) =>
  `n=${s.n} win=${(s.win * 100).toFixed(0)}% gross=${f3(s.gross)} fee=${s.fee.toFixed(3)} fund=${f3(s.fund)} avgNet=${f3(s.avgNet)} net=${s.net.toFixed(1)}R PF=${s.pf.toFixed(2)} t=${s.t.toFixed(2)} DD=${s.dd.toFixed(1)}R best=${s.best.toFixed(1)}`;

function report(v: Variant, all: Trade[], from: number, to: number, label: string) {
  const st = stats(all);
  console.log(`${label}|${v.id}|${fmt(st)}`);
  for (let y = new Date(from).getUTCFullYear(); y <= new Date(to - 1).getUTCFullYear(); y++) {
    const xs = all.filter(x => new Date(x.signalAt).getUTCFullYear() === y);
    if (xs.length) console.log(`  ${label} ${y} ${fmt(stats(xs))}`);
  }
  for (const side of ["LONG", "SHORT"] as Side[]) {
    const xs = all.filter(x => x.side === side);
    if (xs.length) console.log(`  ${label} ${side} ${fmt(stats(xs))}`);
  }
  return st;
}

async function main() {
  const [cmd, arg] = process.argv.slice(2);
  mkdirSync(DIR, { recursive: true });
  if (cmd === "fetch") {
    for (const s of (arg ? arg.split(",") : UNIVERSE)) {
      try { await fetchSymbol(s); } catch (e) { console.log(`${s} FAILED ${String(e)}`); }
    }
    return;
  }
  const data = load();
  let end = Infinity;
  for (const s of data.values()) end = Math.min(end, s.h1.t.at(-1)!);
  end = Math.floor(end / DAY) * DAY - 10 * DAY;
  console.log(`symbols=${data.size} [${[...data.keys()].join(",")}] data end ${new Date(end).toISOString().slice(0, 10)}`);
  if (cmd === "run") {
    const only = arg ? arg.split(",") : null;
    for (const v of VARIANTS.filter(v => !only || only.includes(v.id))) {
      const tr = simulate(v, data, TRAIN[0], VALID[1]);
      const a = tr.filter(x => x.signalAt < TRAIN[1]), b = tr.filter(x => x.signalAt >= VALID[0]);
      console.log(`\n=== ${v.id} ${v.name}`);
      const sa = report(v, a, TRAIN[0], TRAIN[1], "TRAIN"), sb = report(v, b, VALID[0], VALID[1], "VALID");
      const sc = stats(tr);
      const pass = sa.n >= 150 && sa.avgNet > 0.05 && sa.pf > 1.2 && sb.n >= 75 && sb.avgNet > 0 && sb.pf > 1.1 && sc.t >= 2.5;
      console.log(`RESULT|${v.id}|${v.name}|TRAIN ${fmt(sa)}|VALID ${fmt(sb)}|ALL t=${sc.t.toFixed(2)}|${pass ? "PASS" : "fail"}`);
    }
    return;
  }
  if (cmd === "diag") {
    // Diagnostics on train+validation only (no rule selection here):
    // 1) how much of the result comes from the best trades;
    // 2) does the ENTRY add value? Same exits and stops, but entries on random days
    //    at the same frequency. If the real rule is not above most random runs, its
    //    profit is market drift (plus survivorship), not a signal.
    const v = VARIANTS.find(x => x.id === arg); if (!v) throw new Error("unknown variant " + arg);
    const tr = simulate(v, data, TRAIN[0], VALID[1]);
    const st = stats(tr), net = tr.map(x => x.r - x.feeR - x.fundR).sort((a, b) => b - a);
    console.log(`DIAG|${v.id}|${fmt(st)}`);
    for (const k of [1, 3, 5, 10]) { const rest = net.slice(k); console.log(`  without best ${k}: avgNet=${f3(rest.reduce((a, b) => a + b, 0) / rest.length)}`); }
    const symDays = [...data.values()].reduce((a, s) => a + s.d1.t.filter(t => t >= TRAIN[0] && t < VALID[1]).length, 0);
    const per = v.every === WEEK ? symDays / 7 : v.every === H4 ? symDays * 6 : symDays;
    const prob = Math.min(0.9, tr.length / per * 1.15);
    const sides: Side[] = tr.some(x => x.side === "SHORT") ? ["LONG", "SHORT"] : ["LONG"];
    const results: number[] = [];
    for (let seed = 1; seed <= 40; seed++) {
      let a = seed * 2654435761 >>> 0;
      const rnd = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
      const rv: Variant = { id: "RND", name: "random", every: v.every, gen: x => {
        if (x.id < 210 || rnd() > prob) return null;
        const side = sides[Math.floor(rnd() * sides.length)];
        const tmpl = v.rank ? { stopDist: 2.5 * x.s.d1.atr[x.id], exit: { kind: "time", until: "week" } as Exit } : null;
        if (tmpl) return { side, ...tmpl };
        // same stop and exit definitions as the rule being tested
        const fam = v.id;
        if (fam === "T1" || fam === "T2") return { side, stopDist: 2 * x.s.d1.atr[x.id], exit: { kind: "channel", look: 10 } };
        if (fam === "T3" || fam === "T5") return { side, stopDist: 3 * x.s.d1.atr[x.id], exit: { kind: "chandelier", mult: 3, tf: "d1" } };
        return null;
      } };
      const rt = simulate(rv, data, TRAIN[0], VALID[1]);
      const rs = stats(rt); results.push(rs.avgNet);
      if (seed <= 3) console.log(`  random seed ${seed}: ${fmt(rs)}`);
    }
    results.sort((a, b) => a - b);
    const above = results.filter(x => x < st.avgNet).length;
    console.log(`  random entries (40 runs): median avgNet=${f3(results[20])} p10=${f3(results[4])} p90=${f3(results[35])}; real rule beats ${above}/40`);
    return;
  }
  if (cmd === "holdout") {
    const v = VARIANTS.find(x => x.id === arg); if (!v) throw new Error("unknown variant " + arg);
    const tr = simulate(v, data, VALID[1], end);
    const s = report(v, tr, VALID[1], end, "HOLDOUT");
    const byMonth = new Map<string, Trade[]>();
    for (const x of tr) { const k = new Date(x.signalAt).toISOString().slice(0, 7); byMonth.set(k, [...(byMonth.get(k) ?? []), x]); }
    for (const [k, xs] of byMonth) console.log(`  ${k} ${fmt(stats(xs))}`);
    console.log(`HOLDOUT-VERDICT|${v.id}|${s.avgNet > 0 && s.pf > 1.1 ? "PASS" : "FAIL"}`);
    return;
  }
  throw new Error("usage: fetch [symbols] | run [ids] | holdout <id>");
}
if (process.argv[1]?.endsWith("research-trend.ts")) main().catch(e => { console.error(e); process.exit(1); });
