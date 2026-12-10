/* eslint-disable @typescript-eslint/no-explicit-any -- the settlement state bag mirrors gold-lab, which keeps it untyped JSON. */
/**
 * Backtest replay of the six live Gold XAU engines (supabase/functions/gold-lab).
 * Same entry formulas, same settlement rules, same publishing to the feed
 * (grid R scaled 7/3, "time" closes become TIMEOUT, result_r before costs).
 *
 * Differences from live:
 *   - Live settles on 1-minute candles; the replay settles on 5-minute candles.
 *     Stops are checked before targets in a candle, so this is the cautious side.
 *   - The ±30 minute high-impact news pause is not applied: the calendar table
 *     only starts in Dec 2026.
 *   - Indicators run over the whole history instead of the last 1000 candles.
 * One open trade per engine, like live.
 */
import type { SimRow } from "./crypto.ts";

export type GK = { t: number; o: number; h: number; l: number; c: number };
type Side = "LONG" | "SHORT";
type Bars = { t: number[]; o: number[]; h: number[]; l: number[]; c: number[]; ms: number; atr: number[]; ema20: number[]; ema50: number[]; ema200: number[]; rsi2: number[] };
export type GoldEngine = "grid15" | "ny5" | "sc15" | "sc5" | "h4" | "d1";
export const GOLD_SIM_ENGINES: GoldEngine[] = ["grid15", "sc15", "sc5", "ny5", "h4", "d1"];
export const GOLD_PUB: Record<GoldEngine, { id: string; tf: string }> = {
  grid15: { id: "gold-grid", tf: "15m" }, sc15: { id: "gold-scalp-15m", tf: "15m" }, sc5: { id: "gold-scalp-5m", tf: "5m" },
  ny5: { id: "gold-ny-5m", tf: "5m" }, h4: { id: "gold-swing-4h", tf: "4h" }, d1: { id: "gold-trend-d1", tf: "1d" },
};

const MIN = 60_000, H = 60 * MIN, DAY = 24 * H, M5 = 5 * MIN;
const iso = (t: number) => new Date(t).toISOString();
const round = (v: number) => Number(v.toFixed(2));
const leverageFor = (entry: number, stop: number) => Math.min(50, Math.max(1, Math.ceil(1 / ((Math.abs(entry - stop) / entry) * 100))));

function ema(v: number[], p: number) { const k = 2 / (p + 1), o: number[] = []; v.forEach((x, i) => o.push(i ? x * k + o[i - 1] * (1 - k) : x)); return o; }
function atr(b: GK[], p = 14) { const o: number[] = []; b.forEach((x, i) => { const tr = i ? Math.max(x.h - x.l, Math.abs(x.h - b[i - 1].c), Math.abs(x.l - b[i - 1].c)) : x.h - x.l; o.push(i < p ? (i ? (o[i - 1] * i + tr) / (i + 1) : tr) : (o[i - 1] * (p - 1) + tr) / p); }); return o; }
function rsi(v: number[], p: number) { const o = new Array(v.length).fill(50); let g = 0, l = 0; for (let i = 1; i < v.length; i++) { const d = v[i] - v[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0); if (i <= p) { g += up / p; l += dn / p; } else { g = (g * (p - 1) + up) / p; l = (l * (p - 1) + dn) / p; } o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } return o; }
export function bars(k: GK[], ms: number): Bars {
  const c = k.map(x => x.c);
  return { t: k.map(x => x.t), o: k.map(x => x.o), h: k.map(x => x.h), l: k.map(x => x.l), c, ms, atr: atr(k), ema20: ema(c, 20), ema50: ema(c, 50), ema200: ema(c, 200), rsi2: rsi(c, 2) };
}
/** Index of the last bar closed by time t, or -1. */
function lastClosed(b: Bars, t: number) { let lo = 0, hi = b.t.length; while (lo < hi) { const m = (lo + hi) >>> 1; if (b.t[m] + b.ms <= t) lo = m + 1; else hi = m; } return lo - 1; }

type Sig = { side: Side; entry: number; stop: number; target: number | null; levels?: number[]; state: Record<string, any> };
function pullback(b: Bars, i: number, hb: Bars, o: { rsiLo: number; k: number; stopAtr: number; tR: number; valid: number; maxBars: number }): Sig | null {
  if (i < 210) return null;
  const hi = lastClosed(hb, b.t[i] + b.ms); if (hi < 210) return null;
  const up = hb.ema50[hi] > hb.ema200[hi] && hb.c[hi] > hb.ema50[hi], dn = hb.ema50[hi] < hb.ema200[hi] && hb.c[hi] < hb.ema50[hi];
  const a = b.atr[i];
  let dir = 0;
  if (up && b.rsi2[i] < o.rsiLo && b.c[i] > b.ema200[i]) dir = 1;
  else if (dn && b.rsi2[i] > 100 - o.rsiLo && b.c[i] < b.ema200[i]) dir = -1;
  if (!dir) return null;
  const entry = b.c[i] - dir * o.k * a, risk = o.stopAtr * a;
  return { side: dir > 0 ? "LONG" : "SHORT", entry, stop: entry - dir * risk, target: entry + dir * o.tR * risk,
    state: { kind: "target", limit: o.k > 0, validUntil: b.t[i] + b.ms + o.valid * b.ms, maxMs: o.maxBars * b.ms, risk } };
}
const trendUp = (b: Bars, i: number) => b.c[i] > b.ema20[i] && b.ema20[i] > b.ema50[i] && b.ema20[i] > b.ema20[i - 3];
const trendDn = (b: Bars, i: number) => b.c[i] < b.ema20[i] && b.ema20[i] < b.ema50[i] && b.ema20[i] < b.ema20[i - 3];
function ny5(b: Bars, i: number, h1: Bars, h4: Bars): Sig | null {
  if (i < 60) return null;
  const at = b.t[i] + b.ms, m = (at % DAY) / MIN, d = new Date(b.t[i]).getUTCDay();
  if (m < 780 || m >= 1080 || d === 0 || d === 6) return null;
  const j = lastClosed(h1, at), k = lastClosed(h4, at); if (j < 60 || k < 60) return null;
  const body = (b.c[i] - b.o[i]) / b.atr[i];
  const L = trendUp(h4, k) && trendUp(h1, j) && b.c[i - 1] < b.ema20[i - 1] && b.c[i] > b.ema20[i] && b.c[i] > b.h[i - 1] && body > 0.35;
  const S = trendDn(h4, k) && trendDn(h1, j) && b.c[i - 1] > b.ema20[i - 1] && b.c[i] < b.ema20[i] && b.c[i] < b.l[i - 1] && body < -0.35;
  if (L === S) return null;
  const dir = L ? 1 : -1, risk = Math.max(2.5 * b.atr[i], 0.75 * h1.atr[j]);
  return { side: L ? "LONG" : "SHORT", entry: b.c[i], stop: b.c[i] - dir * risk, target: b.c[i] + dir * 1.5 * risk, state: { kind: "target", limit: false, maxMs: 48 * b.ms, risk } };
}
function grid15(b: Bars, i: number, h4: Bars): Sig | null {
  const s = pullback(b, i, h4, { rsiLo: 10, k: 0, stopAtr: 1, tR: 1, valid: 1, maxBars: 1 });
  if (!s) return null;
  const dir = s.side === "LONG" ? 1 : -1, step = b.atr[i], e0 = b.c[i];
  return { side: s.side, entry: e0, stop: e0 - 3 * dir * step, target: e0 + dir * 0.25 * step, levels: [e0, e0 - dir * step, e0 - 2 * dir * step],
    state: { kind: "grid", step, units: [1, 1, 2], filled: 0, cost: 0, n: 0, maxMs: DAY, risk: 7 * step } };
}
function donchianH4(b: Bars, i: number): Sig | null {
  if (i < 210) return null;
  let hh = -Infinity, ll = Infinity; for (let j = i - 20; j < i; j++) { hh = Math.max(hh, b.h[j]); ll = Math.min(ll, b.l[j]); }
  const dir = b.c[i] >= hh && b.ema50[i] > b.ema200[i] ? 1 : b.c[i] <= ll && b.ema50[i] < b.ema200[i] ? -1 : 0;
  if (!dir) return null;
  const risk = 2 * b.atr[i];
  return { side: dir > 0 ? "LONG" : "SHORT", entry: b.c[i], stop: b.c[i] - dir * risk, target: null, state: { kind: "trail", trailAtr: 3, maxMs: 120 * b.ms, risk, tf: "240" } };
}
function momD1(b: Bars, i: number): Sig | null {
  if (i < 21) return null;
  const r = b.c[i] / b.c[i - 20] - 1, dir = r > 0.02 ? 1 : r < -0.02 ? -1 : 0;
  if (!dir) return null;
  const risk = 2.5 * b.atr[i];
  return { side: dir > 0 ? "LONG" : "SHORT", entry: b.c[i], stop: b.c[i] - dir * risk, target: null, state: { kind: "trail", trailAtr: 3, maxMs: 40 * b.ms, risk, tf: "D" } };
}

const p2 = (v: number) => v.toFixed(2);
function why(engine: GoldEngine, s: Sig): string[] {
  const st = s.state;
  switch (engine) {
    case "grid15": return ["Gold Grid M15: RSI(2) ekstrem searah tren 4 jam, tahap 1 masuk di harga pasar.",
      `Tahap 2 di ${p2(s.levels![1])} (lot sama dengan tahap 1), tahap 3 di ${p2(s.levels![2])} (2× lot tahap 1). Hard stop ${p2(s.stop)} untuk semua tahap.`,
      `Target = harga rata-rata + ${p2(0.25 * st.step)} (0,25 langkah), maksimal 24 jam. Ukuran posisi di tabel untuk tahap 1; kalau 3 tahap terisi lalu hard stop kena, rugi 2,33R.`];
    case "sc15": return ["RSI(2) M15 ekstrem searah tren 4 jam (EMA50/200).", "Entry limit 0,2 ATR, stop 1 ATR, target 0,25R, maksimal 12 jam."];
    case "sc5": return ["RSI(2) M5 ekstrem searah tren 1 jam (EMA50/200).", "Entry limit 0,2 ATR, stop 3 ATR, target 0,25R, maksimal 4 jam."];
    case "ny5": return ["Sesi New York: candle 5 menit kembali menembus EMA20 searah tren 1 jam dan 4 jam.", "Stop 2,5 ATR (min 0,75 ATR 1 jam), target 1,5R, maksimal 4 jam."];
    case "h4": return ["Close 4 jam menembus high/low 20 candle, searah EMA50/200.", "Stop 2 ATR. Breakeven di +1R, 50% di +1,5R, sisanya trailing 3 ATR."];
    case "d1": return ["Momentum 20 hari lebih dari 2%.", "Stop 2,5 ATR. Breakeven di +1R, 50% di +1,5R, sisanya trailing 3 ATR, maksimal 40 hari."];
  }
}

/** Settle one signal on 5m candles starting after the signal. Mirrors gold-lab settle(). */
function settle(sig: Sig, signalAt: number, m: Bars, startIdx: number, tfAtr: Map<string, Bars>):
  { status: "WIN" | "LOSS" | "TIMEOUT" | "EXPIRED" | "OPEN"; closedAt: number | null; freeAt: number; exit?: number; reason?: string; grossR?: number; avg?: number; entry: number; filledAt: number | null; partial: number | null } {
  const st = { ...sig.state } as Record<string, any>, dir = sig.side === "LONG" ? 1 : -1;
  let entry = sig.entry, stop = sig.stop, filledAt: number | null = null;
  const target = sig.target, risk = Number(st.risk);
  const done = (exit: number, t: number, reason: string, grossR: number, avg = entry) =>
    ({ status: (reason === "time" ? "TIMEOUT" : grossR > 0 ? "WIN" : "LOSS") as "WIN", closedAt: t, freeAt: t, exit, reason, grossR, avg, entry, filledAt, partial: st.partial ?? null });
  for (let i = startIdx; i < m.t.length; i++) {
    const k = { t: m.t[i], o: m.o[i], h: m.h[i], l: m.l[i], c: m.c[i] };
    if (k.t < signalAt) continue;
    const t = k.t + m.ms;
    if (filledAt === null) {
      if (st.kind === "target" && st.limit) {
        if (t > st.validUntil) return { status: "EXPIRED", closedAt: st.validUntil, freeAt: t, entry, filledAt: null, partial: null };
        const tick = entry * 1e-5;
        if (!(dir > 0 ? k.l < entry - tick : k.h > entry + tick)) continue;
        filledAt = k.t;
      } else {
        entry = k.o; filledAt = k.t; const shift = entry - sig.entry;
        if (st.kind === "grid") { st.shift = shift; st.cost = entry; st.n = 1; st.filled = 1; }
        else { stop += shift; if (target !== null) st.target = target + shift; }
      }
    }
    const held = t - filledAt;
    if (st.kind === "grid") {
      const lv = sig.levels!, u = st.units as number[], shift = Number(st.shift ?? 0);
      while (st.filled < 3 && (dir > 0 ? k.l <= lv[st.filled] + shift : k.h >= lv[st.filled] + shift)) { st.cost += (lv[st.filled] + shift) * u[st.filled]; st.n += u[st.filled]; st.filled++; }
      const avg = st.cost / st.n, hardStop = lv[0] + shift - 3 * dir * st.step, tp = avg + dir * 0.25 * st.step;
      if (dir > 0 ? k.l <= hardStop : k.h >= hardStop) { const ex = dir > 0 ? Math.min(k.o, hardStop) : Math.max(k.o, hardStop); return done(ex, t, "stop", dir * (ex - avg) * st.n / risk, avg); }
      if (dir > 0 ? k.h >= tp : k.l <= tp) return done(tp, t, "target", dir * (tp - avg) * st.n / risk, avg);
      if (held >= st.maxMs) return done(k.c, t, "time", dir * (k.c - avg) * st.n / risk, avg);
    } else {
      const tgt = st.target ?? target;
      if (dir > 0 ? k.l <= stop : k.h >= stop) {
        const ex = dir > 0 ? Math.min(k.o, stop) : Math.max(k.o, stop), half = st.partial != null ? 0.5 : 0;
        return done(ex, t, st.be ? "trail" : "stop", (half * dir * ((st.partial ?? entry) - entry) + (1 - half) * dir * (ex - entry)) / risk);
      }
      if (tgt != null && (dir > 0 ? k.h >= tgt : k.l <= tgt)) return done(tgt, t, "target", dir * (tgt - entry) / risk);
      if (st.kind === "trail") {
        st.ext = dir > 0 ? Math.max(st.ext ?? entry, k.h) : Math.min(st.ext ?? entry, k.l);
        const fav = dir * (st.ext - entry) / risk;
        if (!st.be && fav >= 1) { st.be = true; stop = dir > 0 ? Math.max(stop, entry) : Math.min(stop, entry); }
        if (st.partial == null && fav >= 1.5) st.partial = entry + dir * 1.5 * risk;
        const tb = tfAtr.get(st.tf); const bi = tb ? lastClosed(tb, t) : -1; const a = bi >= 0 ? tb!.atr[bi] : risk / 2;
        if (st.be) { const ts = st.ext - dir * st.trailAtr * a; stop = dir > 0 ? Math.max(stop, ts) : Math.min(stop, ts); }
      }
      if (held >= st.maxMs) {
        const half = st.partial != null ? 0.5 : 0;
        return done(k.c, t, "time", (half * dir * ((st.partial ?? entry) - entry) + (1 - half) * dir * (k.c - entry)) / risk);
      }
    }
  }
  return { status: "OPEN", closedAt: null, freeAt: Infinity, entry, filledAt, partial: st.partial ?? null };
}

export type GoldData = { k5: GK[]; k15: GK[]; k60: GK[]; k240: GK[]; kD: GK[] };

/** Every signal one gold engine would have published with bar closes in [from, to). */
export function goldSim(engine: GoldEngine, data: GoldData, from: number, to: number): SimRow[] {
  const b5 = bars(data.k5, M5), b15 = bars(data.k15, 15 * MIN), b60 = bars(data.k60, H), b240 = bars(data.k240, 4 * H), bD = bars(data.kD, DAY);
  const tfAtr = new Map<string, Bars>([["240", b240], ["D", bD]]);
  const sigBars = engine === "grid15" || engine === "sc15" ? b15 : engine === "sc5" || engine === "ny5" ? b5 : engine === "h4" ? b240 : bD;
  const fn = (i: number): Sig | null => {
    switch (engine) {
      case "grid15": return grid15(b15, i, b240);
      case "sc15": return pullback(b15, i, b240, { rsiLo: 10, k: 0.2, stopAtr: 1, tR: 0.25, valid: 3, maxBars: 48 });
      case "sc5": return pullback(b5, i, b60, { rsiLo: 10, k: 0.2, stopAtr: 3, tR: 0.25, valid: 3, maxBars: 48 });
      case "ny5": return ny5(b5, i, b60, b240);
      case "h4": return donchianH4(b240, i);
      case "d1": return momD1(bD, i);
    }
  };
  const P = GOLD_PUB[engine];
  const out: SimRow[] = [];
  let freeAt = 0;
  for (let i = 0; i < sigBars.t.length; i++) {
    const at = sigBars.t[i] + sigBars.ms;
    if (at < from) continue;
    if (at >= to) break;
    if (at < freeAt) continue;
    const s = fn(i); if (!s) continue;
    const dir = s.side === "LONG" ? 1 : -1;
    const grid = s.state.kind === "grid", scale = grid ? 7 / 3 : 1;
    // Live runs at minute 1 past each 5m close, so settlement starts with the next 5m candle.
    let start = lastClosed(b5, at) + 1; if (start < 0) start = 0;
    const res = settle(s, at, b5, start, tfAtr);
    const reasons = why(engine, s);
    const shift = res.filledAt !== null && !(s.state.kind === "target" && s.state.limit) ? res.entry - s.entry : 0;
    out.push({
      engine: P.id, symbol: "XAUUSDT", timeframe: P.tf, side: s.side, entry: round(res.entry), stop: round(s.stop + shift),
      take_profit: s.target == null ? null : round(s.target + shift), leverage: leverageFor(s.entry, s.stop), signal_at: iso(at),
      filled_at: res.filledAt === null ? null : iso(res.filledAt), closed_at: res.closedAt === null ? null : iso(res.closedAt), status: res.status,
      exit_price: res.exit == null ? null : round(res.exit), exit_reason: res.status === "EXPIRED" ? null : res.reason ?? null,
      result_r: res.grossR == null ? null : Number((res.grossR * scale).toFixed(4)),
      result_pct: res.exit == null || res.avg == null ? null : Number((dir * (res.exit - res.avg) / res.avg * 100).toFixed(4)),
      cancel_reason: res.status === "EXPIRED" ? "EXPIRED" : null, partial_price: res.partial == null ? null : round(res.partial), reasons,
    });
    freeAt = res.freeAt;
  }
  return out;
}
