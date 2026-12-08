/**
 * Intraday 15m entry: daily VWAP pullback in the 1h EMA50 trend.
 *
 * The setup is unchanged (price has come within 0.5 ATR of VWAP without
 * trading through it). The limit is not. A limit at VWAP can sit more than
 * half an R behind the signal close, so the 0.5R MISSED rule is already
 * true at publish and the order never has a chance to fill.
 *
 * The limit is the price closer to the close between VWAP and a quarter-R
 * behind the close, and it never goes through the close. Near VWAP that is
 * still the VWAP limit. When the close has extended, the limit is shallower,
 * so a quarter-R of room remains between the close and the 0.5R MISSED price.
 * Unfilled signals stay out of the track record.
 */

import { INITIAL_STOP, initialStop } from "./initial-stop.ts";
import { missedPrice } from "./pending-validity.ts";

export const INTRADAY_ENTRY = {
  /**
   * Deepest limit, in R, behind the signal close.
   * MISSED is 0.5R, so 0.25 leaves a quarter-R past the close before a cancel.
   */
  maxPullbackFromCloseR: 0.25,
} as const;

export type IntraCandle = { t: number; o: number; h: number; l: number; c: number; v: number };
export type IntraSide = "LONG" | "SHORT";

const MIN = 60_000;
const M15 = 15 * MIN;
const H = 3_600_000;
const DAY = 24 * H;

export function missRoomR(side: IntraSide, close: number, entry: number, stop: number): number {
  const risk = Math.abs(entry - stop);
  if (!(risk > 0) || !Number.isFinite(close)) return 0;
  const dir = side === "LONG" ? 1 : -1;
  return (dir * (missedPrice(side, entry, stop) - close)) / risk;
}

export function placeIntradayLimit(input: {
  side: IntraSide;
  close: number;
  vwap: number;
  atr: number;
  priorBars: readonly { high: number; low: number }[];
}): { entry: number; stop: number; distance: number; tp: number; placement: "vwap" | "shallow" } {
  const { side, close, vwap, atr, priorBars } = input;
  const profile = INITIAL_STOP["intraday-15m"];
  const dir = side === "LONG" ? 1 : -1;
  const pull = INTRADAY_ENTRY.maxPullbackFromCloseR;
  const clamp = (px: number) => side === "LONG"
    ? Math.min(close, Math.max(vwap, px))
    : Math.max(close, Math.min(vwap, px));
  const seed = initialStop({ side, entry: vwap, atr, priorBars, profile });
  let entry = clamp(close - dir * pull * seed.distance);
  let chosen = initialStop({ side, entry, atr, priorBars, profile });
  // A tighter final stop makes the same limit a deeper pullback in R.
  // Move toward the close only; a wider stop keeps the extra room.
  for (let n = 0; n < 3; n++) {
    const room = dir * (missedPrice(side, entry, chosen.stop) - close);
    if (room + 1e-8 >= pull * chosen.distance) break;
    const next = clamp(close - dir * pull * chosen.distance);
    if (dir * (next - entry) <= 1e-12) break;
    entry = next;
    chosen = initialStop({ side, entry, atr, priorBars, profile });
  }
  const placement = Math.abs(entry - vwap) <= Math.max(1e-8, Math.abs(vwap) * 1e-9) ? "vwap" : "shallow";
  return {
    entry,
    stop: chosen.stop,
    distance: chosen.distance,
    tp: entry + dir * 2 * chosen.distance,
    placement,
  };
}

const ema = (v: number[], p: number) => {
  const k = 2 / (p + 1);
  const o: number[] = [];
  v.forEach((x, i) => o.push(i ? x * k + o[i - 1] * (1 - k) : x));
  return o;
};

function atr(c: readonly IntraCandle[], p = 14) {
  const o: number[] = [];
  c.forEach((x, i) => {
    const tr = i ? Math.max(x.h - x.l, Math.abs(x.h - c[i - 1].c), Math.abs(x.l - c[i - 1].c)) : x.h - x.l;
    o.push(i < p ? (i ? (o[i - 1] * i + tr) / (i + 1) : tr) : (o[i - 1] * (p - 1) + tr) / p);
  });
  return o;
}

function aggregate(rows: readonly IntraCandle[], from: number, to: number): IntraCandle[] {
  const out: IntraCandle[] = [];
  const need = to / from;
  let cur: IntraCandle | null = null;
  let n = 0;
  for (const r of rows) {
    const b = Math.floor(r.t / to) * to;
    if (!cur || cur.t !== b) {
      if (cur && n === need) out.push(cur);
      cur = { ...r, t: b };
      n = 1;
    } else {
      cur.h = Math.max(cur.h, r.h);
      cur.l = Math.min(cur.l, r.l);
      cur.c = r.c;
      cur.v += r.v;
      n++;
    }
  }
  if (cur && n === need) out.push(cur);
  return out;
}

function sessionVwap(c: readonly IntraCandle[]): number {
  let day = -1;
  let pv = 0;
  let vv = 0;
  let vwap = c.length ? c[c.length - 1].c : 0;
  for (const x of c) {
    const d = Math.floor(x.t / DAY);
    if (d !== day) { day = d; pv = 0; vv = 0; }
    const tp = (x.h + x.l + x.c) / 3;
    pv += tp * x.v;
    vv += x.v;
    vwap = vv ? pv / vv : x.c;
  }
  return vwap;
}

function reasons(side: IntraSide, placement: "vwap" | "shallow"): string[] {
  const trend = side === "LONG" ? "naik" : "turun";
  const entry = placement === "vwap"
    ? "Entry limit di VWAP."
    : "Entry limit maks 0,25R di belakang close (lebih dekat dari VWAP).";
  return [
    `Pullback ke VWAP harian searah tren 1 jam (${trend})`,
    `${entry} Breakeven di +1R, 50% di +1,5R, sisanya trailing atau target 2R`,
  ];
}

export function intradayVwapEntry(candles: readonly IntraCandle[]) {
  const i = candles.length - 1;
  if (i < 60) return null;
  const vwap = sessionVwap(candles);
  const h1 = aggregate(candles, M15, H).filter(x => x.t + H <= candles[i].t + M15);
  const j = h1.length - 1;
  if (j < 55) return null;
  const e = ema(h1.map(x => x.c), 50);
  const slope = (e[j] - e[j - 5]) / e[j];
  const k = candles[i];
  const a = atr(candles)[i];
  if (!Number.isFinite(a) || !(a > 0) || !Number.isFinite(vwap) || !(vwap > 0)) return null;
  const side: IntraSide | null = slope > 0.002 && k.c > e[j] && k.l > vwap && k.l - vwap < 0.5 * a ? "LONG"
    : slope < -0.002 && k.c < e[j] && k.h < vwap && vwap - k.h < 0.5 * a ? "SHORT" : null;
  if (!side) return null;
  const profile = INITIAL_STOP["intraday-15m"];
  // Candles store h/l. initialStop reads high/low; passing the raw candle
  // drops the swing and the stop collapses to the ATR band.
  const priorBars = candles.slice(Math.max(0, i - profile.structureLookback), i)
    .map(b => ({ high: b.h, low: b.l }));
  const placed = placeIntradayLimit({ side, close: k.c, vwap, atr: a, priorBars });
  return { side, vwap, close: k.c, atr: a, ...placed, reasons: reasons(side, placed.placement) };
}
