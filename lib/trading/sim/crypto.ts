/**
 * Backtest replay of the three live crypto engines on historical candles.
 *
 * Entries call the same rule code the edge functions call (intradayVwapEntry,
 * initialStop, stepPending, stepExit, correlationAllows, republishBlocked).
 * Differences from live, all on the conservative side or neutral:
 *   - Live manages open trades on 1-minute candles. The replay uses the engine's
 *     own management candle (15m intraday, 1h swing/trend). stepExit fills a stop
 *     before a target inside the same candle, so a coarser candle can only turn
 *     a win into a loss, never the other way round.
 *   - ATR is computed over the whole history instead of the live 200–400 bar window.
 *   - result_r is before exchange fees and funding, the same as the live journey.
 *
 * Two steps. `*Candidates` replays one symbol: every signal the rule would publish
 * and what happened to it on its own. `selectCandidates` then applies the book
 * rules across symbols in time order (one position per symbol, republish
 * cooldown, per-side cap, correlation cap), exactly what the live scan checks
 * before it inserts a row.
 */
import { EXIT_PROFILES, blendedPct, blendedR, statusForClose, stepExit, type ExitState } from "../v2/exit-policy.ts";
import { INITIAL_STOP, initialStop } from "../v2/initial-stop.ts";
import { correlationAllows } from "../v2/correlation-cap.ts";
import { intradayVwapEntry } from "../v2/intraday-entry.ts";
import { stepPending, timeCapCandlesFor } from "../v2/pending-validity.ts";
import { republishBlocked, type CancelStamp } from "../v2/republish-cooldown.ts";

export type K = { t: number; o: number; h: number; l: number; c: number; v: number };
export type Side = "LONG" | "SHORT";
export type SimStatus = "WIN" | "LOSS" | "TIMEOUT" | "EXPIRED" | "OPEN";
export type SimRow = {
  engine: string; symbol: string; timeframe: string; side: Side;
  entry: number; stop: number; take_profit: number | null; leverage: number;
  signal_at: string; filled_at: string | null; closed_at: string | null;
  status: SimStatus; exit_price: number | null; exit_reason: string | null;
  result_r: number | null; result_pct: number | null; cancel_reason: string | null;
  partial_price: number | null; reasons: string[];
};

const MIN = 60_000, H = 60 * MIN, H4 = 4 * H, DAY = 24 * H, M15 = 15 * MIN;
const SLIP = 0.0002;
export const INTRA = "intraday-15m", SWING = "swing-4h", TREND = "trend-d1";
export const SWING_UNIVERSE = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "BNBUSDT", "DOGEUSDT", "ADAUSDT", "AVAXUSDT",
  "LINKUSDT", "LTCUSDT", "DOTUSDT", "TRXUSDT", "BCHUSDT", "ETCUSDT", "ATOMUSDT", "NEARUSDT", "FILUSDT", "UNIUSDT",
  "AAVEUSDT", "XLMUSDT", "HBARUSDT", "ALGOUSDT", "ICPUSDT", "INJUSDT", "OPUSDT", "APTUSDT", "ARBUSDT", "SUIUSDT", "SANDUSDT"];
export const TREND_UNIVERSE = SWING_UNIVERSE;
export const INTRA_UNIVERSE = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "BNBUSDT", "DOGEUSDT", "ADAUSDT", "AVAXUSDT", "LINKUSDT", "SUIUSDT", "LTCUSDT", "DOTUSDT"];
const MAX_PER_SIDE = 5;

const iso = (t: number) => new Date(t).toISOString();
const r8 = (v: number) => Number(v.toFixed(8));
const r4 = (v: number) => Number(v.toFixed(4));
const leverageFor = (entry: number, stop: number) => Math.min(5, Math.max(1, Math.ceil(1 / ((Math.abs(entry - stop) / entry) * 100))));
const slipped = (price: number, dir: number) => price * (1 - dir * SLIP);

export function atr(c: readonly { h: number; l: number; c: number }[], p = 14) {
  const o: number[] = [];
  c.forEach((x, i) => {
    const tr = i ? Math.max(x.h - x.l, Math.abs(x.h - c[i - 1].c), Math.abs(x.l - c[i - 1].c)) : x.h - x.l;
    o.push(i < p ? (i ? (o[i - 1] * i + tr) / (i + 1) : tr) : (o[i - 1] * (p - 1) + tr) / p);
  });
  return o;
}
/** ATR of the last higher-timeframe bar closed by `time`. */
function atrAsOf(bars: readonly K[], values: readonly number[], time: number, barMs: number) {
  let lo = 0, hi = bars.length;
  while (lo < hi) { const m = (lo + hi) >>> 1; if (bars[m].t + barMs <= time) lo = m + 1; else hi = m; }
  return lo ? values[lo - 1] : (values[0] ?? 0);
}
/** First index with t >= time. */
function firstAt(bars: readonly K[], time: number) {
  let lo = 0, hi = bars.length;
  while (lo < hi) { const m = (lo + hi) >>> 1; if (bars[m].t < time) lo = m + 1; else hi = m; }
  return lo;
}

type Closed = Pick<SimRow, "status" | "closed_at" | "exit_price" | "exit_reason" | "result_r" | "result_pct" | "partial_price">;
function closeWith(state: ExitState, close: { price: number; reason: string; at: number }, partialFraction: number, dir: number, slip: boolean): Closed {
  const exit = slip && close.reason !== "target" ? slipped(close.price, dir) : close.price;
  const r = blendedR(state, exit, partialFraction);
  return {
    status: statusForClose(close.reason as "stop", r), closed_at: iso(close.at), exit_price: r8(exit), exit_reason: close.reason,
    result_r: r4(r), result_pct: r4(blendedPct(state, exit, partialFraction)), partial_price: state.partialPrice == null ? null : r8(state.partialPrice),
  };
}
const openRow: Closed = { status: "OPEN", closed_at: null, exit_price: null, exit_reason: null, result_r: null, result_pct: null, partial_price: null };

// ---------- Intraday 15m ----------
/** Every intraday signal for one symbol whose bar closes in [from, to). bars: 15m, oldest first, with ≥1000 bars of warm-up. */
export function intradayCandidates(symbol: string, bars: readonly K[], from: number, to: number): SimRow[] {
  const out: SimRow[] = [];
  const a = atr(bars);
  const profile = EXIT_PROFILES[INTRA];
  const cap = timeCapCandlesFor(INTRA)!;
  for (let i = 999; i < bars.length; i++) {
    const signalAt = bars[i].t + M15;
    if (signalAt < from) continue;
    if (signalAt >= to) break;
    // The live scan reads the last 1000 closed 15m candles.
    const o = intradayVwapEntry(bars.slice(i - 999, i + 1));
    if (!o) continue;
    const dir = o.side === "LONG" ? 1 : -1;
    const row: SimRow = {
      engine: INTRA, symbol, timeframe: "15m", side: o.side, entry: r8(o.entry), stop: r8(o.stop), take_profit: r8(o.tp),
      leverage: leverageFor(o.entry, o.stop), signal_at: iso(signalAt), filled_at: null, cancel_reason: null, reasons: o.reasons, ...openRow,
    };
    let filled = -1;
    for (let j = i + 1; j < bars.length; j++) {
      const b = bars[j];
      if (b.l <= o.entry && o.entry <= b.h) { filled = j; break; }
      const step = stepPending({ side: o.side, entry: o.entry, stop: o.stop, signalAt, engine: INTRA }, { high: b.h, low: b.l, time: b.t, durationMs: M15 });
      if (step.action === "cancel") { Object.assign(row, { status: "EXPIRED", cancel_reason: step.reason, closed_at: iso(step.at) }); break; }
      if (j - i >= cap) break;
    }
    if (row.status === "EXPIRED") { out.push(row); continue; }
    if (filled < 0) { if (bars.length - 1 - i > cap) Object.assign(row, { status: "EXPIRED", cancel_reason: "EXPIRED", closed_at: iso(signalAt + cap * M15) }); out.push(row); continue; }
    row.filled_at = iso(bars[filled].t);
    let state: ExitState = { side: o.side, entry: o.entry, initialStop: o.stop, stop: o.stop, phase: "initial", extreme: o.entry, partialPrice: null, reached1R: false, filledAt: bars[filled].t };
    for (let k = filled; k < bars.length; k++) {
      const b = bars[k];
      const step = stepExit(state, { open: b.o, high: b.h, low: b.l, close: b.c, time: b.t, durationMs: M15 }, a[k] ?? 0, profile, k === filled ? null : o.tp);
      state = step.state;
      if (step.close) { Object.assign(row, closeWith(state, { ...step.close, at: b.t + M15 }, profile.partialFraction, dir, true)); break; }
    }
    out.push(row);
  }
  return out;
}

// ---------- Swing 4h ----------
/** b4: 4h bars with ≥300 bars before `from`; h1: 1h bars from `from` to now. */
export function swingCandidates(symbol: string, b4: readonly K[], h1: readonly K[], from: number, to: number): SimRow[] {
  const out: SimRow[] = [];
  const a4 = atr(b4);
  const profile = EXIT_PROFILES[SWING];
  for (let i = 300; i < b4.length; i++) {
    const signalAt = b4[i].t + H4;
    if (signalAt < from) continue;
    if (signalAt >= to) break;
    let hh = -Infinity, ll = Infinity;
    for (let j = i - 55; j < i; j++) { hh = Math.max(hh, b4[j].h); ll = Math.min(ll, b4[j].l); }
    const c = b4[i].c, side: Side | null = c > hh ? "LONG" : c < ll ? "SHORT" : null;
    if (!side) continue;
    const dir = side === "LONG" ? 1 : -1;
    const sp = INITIAL_STOP[SWING];
    const chosen = initialStop({ side, entry: c, atr: a4[i], priorBars: b4.slice(Math.max(0, i - sp.structureLookback), i).map(b => ({ high: b.h, low: b.l })), profile: sp });
    const stopPct = (chosen.distance / c) * 100;
    const row: SimRow = {
      engine: SWING, symbol, timeframe: "4h", side, entry: r8(c), stop: r8(chosen.stop), take_profit: null, leverage: leverageFor(c, chosen.stop),
      signal_at: iso(signalAt), filled_at: null, cancel_reason: null, ...openRow,
      reasons: [`Close 4 jam ${side === "LONG" ? "di atas high" : "di bawah low"} 55 candle (${side === "LONG" ? hh : ll})`,
        `Stop awal ${stopPct.toFixed(1)}% (struktur atau 1,5× ATR, maks 2,5%). Breakeven di +1R, 50% di +1,5R, sisanya trailing 2× ATR`],
    };
    let k = firstAt(h1, signalAt);
    let state: ExitState | null = null;
    for (; k < h1.length; k++) {
      const b = h1[k];
      if (b.l <= c && c <= b.h) {
        const entry = c * (1 + dir * SLIP);
        state = { side, entry, initialStop: entry - dir * chosen.distance, stop: entry - dir * chosen.distance, phase: "initial", extreme: entry, partialPrice: null, reached1R: false, filledAt: b.t };
        row.filled_at = iso(b.t); row.entry = r8(entry); row.stop = r8(state.initialStop);
        break;
      }
      const step = stepPending({ side, entry: c, stop: chosen.stop, signalAt, engine: SWING }, { high: b.h, low: b.l, time: b.t, durationMs: H });
      if (step.action === "cancel") { Object.assign(row, { status: "EXPIRED", cancel_reason: step.reason, closed_at: iso(step.at) }); break; }
    }
    if (state) {
      for (; k < h1.length; k++) {
        const b = h1[k];
        const step = stepExit(state, { open: b.o, high: b.h, low: b.l, close: b.c, time: b.t, durationMs: H }, atrAsOf(b4, a4, b.t + H, H4), profile, null);
        state = step.state;
        if (step.close) { Object.assign(row, closeWith(state, { ...step.close, at: b.t + H }, profile.partialFraction, dir, true)); break; }
      }
    }
    out.push(row);
  }
  return out;
}

// ---------- Trend harian ----------
function channel(d: readonly K[], i: number, look: number) {
  let hh = -Infinity, ll = Infinity;
  for (let j = Math.max(0, i - look); j < i; j++) { hh = Math.max(hh, d[j].h); ll = Math.min(ll, d[j].l); }
  return { hh, ll };
}
/** d: daily bars with ≥210 bars before `from`; h1: 1h bars from `from` to now. */
export function trendCandidates(symbol: string, d: readonly K[], h1: readonly K[], from: number, to: number): SimRow[] {
  const out: SimRow[] = [];
  const ad = atr(d);
  const profile = EXIT_PROFILES[TREND];
  for (let i = 210; i < d.length; i++) {
    const dayClose = d[i].t + DAY;
    if (dayClose < from) continue;
    if (dayClose >= to) break;
    const { hh, ll } = channel(d, i, 20), c = d[i].c;
    const side: Side | null = c > hh ? "LONG" : c < ll ? "SHORT" : null;
    if (!side) continue;
    const dir = side === "LONG" ? 1 : -1;
    let k = firstAt(h1, dayClose);
    if (k >= h1.length || h1[k].t !== dayClose) continue;
    const entry = h1[k].o;
    const sp = INITIAL_STOP[TREND];
    const chosen = initialStop({ side, entry, atr: ad[i], priorBars: d.slice(Math.max(0, i - sp.structureLookback), i).map(b => ({ high: b.h, low: b.l })), profile: sp });
    const stopPct = (chosen.distance / entry) * 100;
    const row: SimRow = {
      engine: TREND, symbol, timeframe: "1d", side, entry: r8(entry), stop: r8(chosen.stop), take_profit: null,
      leverage: Math.min(5, Math.max(1, Math.ceil(1 / stopPct))), signal_at: iso(dayClose), filled_at: iso(dayClose), cancel_reason: null, ...openRow,
      reasons: [side === "LONG" ? "Close harian menembus high 20 hari" : "Close harian menembus low 20 hari",
        `Stop awal ${stopPct.toFixed(1)}% (struktur atau 1,5× ATR, maks 6%), pindah ke breakeven setelah +1R`,
        side === "LONG" ? "Stop digeser tiap hari ke low 10 hari (hanya naik)" : "Stop digeser tiap hari ke high 10 hari (hanya turun)"],
    };
    let state: ExitState = { side, entry, initialStop: chosen.stop, stop: chosen.stop, phase: "initial", extreme: entry, partialPrice: null, reached1R: false, filledAt: dayClose };
    for (; k < h1.length; k++) {
      const b = h1[k];
      const step = stepExit(state, { open: b.o, high: b.h, low: b.l, close: b.c, time: b.t, durationMs: H }, 0, profile, null);
      state = step.state;
      if (step.close) {
        Object.assign(row, closeWith(state, { price: step.close.price, reason: step.close.reason, at: b.t + H }, profile.partialFraction, dir, false));
        break;
      }
      // Since 10 Dec 2026 the stop steps every daily close to the prior 10-day low/high, only tighter.
      const end = b.t + H;
      if (end % DAY === 0) {
        const di = firstAt(d, end - DAY);
        if (di < d.length && d[di].t + DAY === end && di >= 9) {
          const ch = channel(d, di + 1, 10);
          const level = side === "LONG" ? ch.ll : ch.hh;
          if (side === "LONG" ? level > state.stop : level < state.stop) state = { ...state, stop: level, phase: "trailing" };
        }
      }
    }
    out.push(row);
  }
  return out;
}

// ---------- book rules ----------
export const SCALP30 = "scalp-30m";
const UNIVERSE_OF: Record<string, readonly string[]> = { [INTRA]: INTRA_UNIVERSE, [SWING]: SWING_UNIVERSE, [TREND]: TREND_UNIVERSE, [SCALP30]: SWING_UNIVERSE };

/** Apply the live scan's book rules to every candidate of one engine, in time order.
 *  opts (research only): a different symbol order for ties, and a different cap on open trades per side. */
export function selectCandidates(engine: string, candidates: readonly SimRow[], opts: { order?: readonly string[]; maxPerSide?: number } = {}): SimRow[] {
  const order = opts.order ?? UNIVERSE_OF[engine] ?? [];
  const maxPerSide = opts.maxPerSide ?? MAX_PER_SIDE;
  const sorted = [...candidates].sort((a, b) => Date.parse(a.signal_at) - Date.parse(b.signal_at) || order.indexOf(a.symbol) - order.indexOf(b.symbol));
  const accepted: SimRow[] = [];
  const end = (r: SimRow) => r.closed_at ? Date.parse(r.closed_at) : Infinity;
  // Rows still PENDING/OPEN, and recent cancels. Both are pruned as time moves forward,
  // so a long history stays linear instead of rescanning every accepted row.
  let live: SimRow[] = [];
  let cancels: CancelStamp[] = [];
  const pending: SimRow[] = [];
  const keepMs = 24 * H;
  for (const c of sorted) {
    const now = Date.parse(c.signal_at);
    live = live.filter(r => end(r) > now);
    for (let i = pending.length - 1; i >= 0; i--) {
      const r = pending[i];
      if (end(r) <= now) { cancels.push({ symbol: r.symbol, side: r.side, engine, reason: r.cancel_reason, closedAt: end(r) }); pending.splice(i, 1); }
    }
    cancels = cancels.filter(x => now - x.closedAt < keepMs);
    if (live.some(r => r.symbol === c.symbol)) continue;
    if (engine !== INTRA && live.filter(r => r.side === c.side).length >= maxPerSide) continue;
    if (republishBlocked(cancels, { symbol: c.symbol, side: c.side, engine }, now)) continue;
    if (!correlationAllows(live.map(r => ({ symbol: r.symbol, side: r.side, engine })), { symbol: c.symbol, side: c.side, engine })) continue;
    accepted.push(c);
    live.push(c);
    if (c.status === "EXPIRED" && c.closed_at) pending.push(c);
  }
  return accepted;
}
