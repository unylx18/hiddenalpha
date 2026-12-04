/**
 * Exit rules for a position that is already filled.
 *
 * Numbers live here on purpose so a later change is a constant, not a hunt
 * through the edge functions. Swing 4 Jam is the rule the owner asked for.
 * Intraday uses the same shape on a 15-minute clock. Trend Harian only moves
 * the stop to breakeven; its daily channel exit stays in the trend engine.
 *
 * A bar is applied in this order: a stop already on the book is filled first
 * (a bar that also tags +1R still counts as a stop — the path inside one bar
 * is unknown). Only then do breakeven, the partial and the trail arm, for
 * the next bar. The trail never moves against the trade.
 */

export type Side = "LONG" | "SHORT";
export type ExitPhase = "initial" | "breakeven" | "trailing";
export type ExitReason = "stop" | "breakeven" | "trail" | "time" | "target";

export type ExitProfile = {
  id: string;
  /** Breakeven is this far through entry, so the stop covers round-trip fees. 0.0015 = 0.15%. */
  feePct: number;
  /** Arm breakeven once price has traded this many R beyond entry. */
  breakevenAtR: number;
  /** Book this fraction at partialAtR. null skips the partial. */
  partialAtR: number | null;
  partialFraction: number;
  /** After the partial, trail the rest this many ATRs off the best price. null = do not trail. */
  trailAtrMultiple: number | null;
  /** Market-close if price never prints +1R within this many bars of `barMs`. null = off. */
  timeStopBars: number | null;
  /** Market-close after this many bars even when +1R was reached. null = off. */
  maxHoldBars: number | null;
  /** Length of one signal bar. The time stop counts these, not the candle used to watch price. */
  barMs: number;
};

const H = 3_600_000;

/** Round-trip fee buffer used when the stop moves to breakeven. */
export const EXIT_FEE_PCT = 0.0015;
export const EXIT_BREAKEVEN_AT_R = 1;
/** Lower end of the requested +1.5R to +2R partial, so a +1.5R push is not given back. */
export const EXIT_PARTIAL_AT_R = 1.5;
export const EXIT_PARTIAL_FRACTION = 0.5;
export const EXIT_TRAIL_ATR = 2;
/** 15 closed 4h bars = 60h, inside the requested 48–72h (12–18 bars). */
export const SWING_TIME_STOP_BARS = 15;
/** 16 × 15m = 4h. Intraday should not sit all day without ever reaching +1R. */
export const INTRADAY_TIME_STOP_BARS = 16;
/** Existing intraday hard timeout, kept for the runner after +1R. */
export const INTRADAY_MAX_HOLD_BARS = 36;

export const EXIT_PROFILES: Record<"swing-4h" | "intraday-15m" | "trend-d1", ExitProfile> = {
  "swing-4h": {
    id: "swing-4h",
    feePct: EXIT_FEE_PCT,
    breakevenAtR: EXIT_BREAKEVEN_AT_R,
    partialAtR: EXIT_PARTIAL_AT_R,
    partialFraction: EXIT_PARTIAL_FRACTION,
    trailAtrMultiple: EXIT_TRAIL_ATR,
    timeStopBars: SWING_TIME_STOP_BARS,
    maxHoldBars: null,
    barMs: 4 * H,
  },
  "intraday-15m": {
    id: "intraday-15m",
    feePct: EXIT_FEE_PCT,
    breakevenAtR: EXIT_BREAKEVEN_AT_R,
    partialAtR: EXIT_PARTIAL_AT_R,
    partialFraction: EXIT_PARTIAL_FRACTION,
    trailAtrMultiple: EXIT_TRAIL_ATR,
    timeStopBars: INTRADAY_TIME_STOP_BARS,
    maxHoldBars: INTRADAY_MAX_HOLD_BARS,
    barMs: 15 * 60_000,
  },
  "trend-d1": {
    id: "trend-d1",
    feePct: EXIT_FEE_PCT,
    breakevenAtR: EXIT_BREAKEVEN_AT_R,
    partialAtR: null,
    partialFraction: EXIT_PARTIAL_FRACTION,
    trailAtrMultiple: null,
    timeStopBars: null,
    maxHoldBars: null,
    barMs: 24 * H,
  },
};

export type ExitState = {
  side: Side;
  entry: number;
  initialStop: number;
  stop: number;
  phase: ExitPhase;
  extreme: number;
  partialPrice: number | null;
  reached1R: boolean;
  /** Open time of the fill bar, ms. */
  filledAt: number;
};

export type ExitBar = {
  open: number;
  high: number;
  low: number;
  close: number;
  /** Open time, ms. */
  time: number;
  /** How long this candle is. Defaults to the profile bar, so a 4h test can omit it. */
  durationMs?: number;
};

export type ExitClose = { price: number; reason: ExitReason; at: number };

export type ExitStep = {
  state: ExitState;
  stopMoved: boolean;
  partialFill: number | null;
  close: ExitClose | null;
};

const dirOf = (side: Side) => (side === "LONG" ? 1 : -1);

export function priceAtR(entry: number, initialStop: number, side: Side, r: number): number {
  return entry + dirOf(side) * Math.abs(entry - initialStop) * r;
}

export function rAtPrice(entry: number, initialStop: number, side: Side, price: number): number {
  const risk = Math.abs(entry - initialStop);
  if (!(risk > 0)) return 0;
  return (dirOf(side) * (price - entry)) / risk;
}

export function breakevenStop(entry: number, side: Side, feePct: number): number {
  return entry * (1 + dirOf(side) * feePct);
}

/** R of the whole position: the partial (if it filled) plus the remainder at `exitPrice`. */
export function blendedR(state: Pick<ExitState, "entry" | "initialStop" | "side" | "partialPrice">, exitPrice: number, partialFraction: number): number {
  const full = rAtPrice(state.entry, state.initialStop, state.side, exitPrice);
  if (state.partialPrice == null) return full;
  const part = rAtPrice(state.entry, state.initialStop, state.side, state.partialPrice);
  const f = Math.min(1, Math.max(0, partialFraction));
  return f * part + (1 - f) * full;
}

export function blendedPct(state: Pick<ExitState, "entry" | "side" | "partialPrice">, exitPrice: number, partialFraction: number): number {
  const dir = dirOf(state.side);
  const pct = (price: number) => (dir * (price - state.entry) / state.entry) * 100;
  if (state.partialPrice == null) return pct(exitPrice);
  const f = Math.min(1, Math.max(0, partialFraction));
  return f * pct(state.partialPrice) + (1 - f) * pct(exitPrice);
}

export function statusForClose(reason: ExitReason, r: number): "WIN" | "LOSS" | "TIMEOUT" {
  if (reason === "time") return "TIMEOUT";
  return r > 0 ? "WIN" : "LOSS";
}

function phaseReason(phase: ExitPhase): ExitReason {
  if (phase === "breakeven") return "breakeven";
  if (phase === "trailing") return "trail";
  return "stop";
}

function hitFavor(side: Side, bar: ExitBar, level: number): boolean {
  return side === "LONG" ? bar.high >= level : bar.low <= level;
}

export function stepExit(prev: ExitState, bar: ExitBar, atr: number, profile: ExitProfile, target: number | null = null): ExitStep {
  const long = prev.side === "LONG";
  const state: ExitState = { ...prev };
  const risk = Math.abs(state.entry - state.initialStop);
  const be = breakevenStop(state.entry, state.side, profile.feePct);
  const beTrigger = risk > 0 ? priceAtR(state.entry, state.initialStop, state.side, profile.breakevenAtR) : null;
  const partialTrigger = profile.partialAtR != null && risk > 0
    ? priceAtR(state.entry, state.initialStop, state.side, profile.partialAtR) : null;

  const gapped = long ? bar.open <= state.stop : bar.open >= state.stop;
  const stopped = long ? bar.low <= state.stop : bar.high >= state.stop;
  if (gapped || stopped) {
    return {
      state, stopMoved: false, partialFill: null,
      close: { price: gapped ? bar.open : state.stop, reason: phaseReason(state.phase), at: bar.time },
    };
  }

  let stopMoved = false;
  let partialFill: number | null = null;
  if (beTrigger != null && hitFavor(state.side, bar, beTrigger)) state.reached1R = true;
  const beIsBetter = long ? state.stop < be : state.stop > be;
  if (state.reached1R && beIsBetter) {
    state.stop = be;
    state.phase = state.phase === "trailing" ? "trailing" : "breakeven";
    stopMoved = true;
  }
  if (partialTrigger != null && state.partialPrice == null && hitFavor(state.side, bar, partialTrigger)) {
    state.partialPrice = partialTrigger;
    partialFill = partialTrigger;
    if (profile.trailAtrMultiple != null) state.phase = "trailing";
  }
  if (profile.trailAtrMultiple != null && state.partialPrice != null && atr > 0) {
    state.extreme = long ? Math.max(state.extreme, bar.high) : Math.min(state.extreme, bar.low);
    const trail = state.extreme - dirOf(state.side) * profile.trailAtrMultiple * atr;
    const tighter = long ? trail > state.stop : trail < state.stop;
    if (tighter) {
      state.stop = trail;
      state.phase = "trailing";
      stopMoved = true;
    }
  }

  const finish = (close: ExitClose): ExitStep => ({ state, stopMoved, partialFill, close });

  if (target != null && Number.isFinite(target) && hitFavor(state.side, bar, target)) {
    if (partialTrigger != null && state.partialPrice == null) {
      state.partialPrice = partialTrigger;
      partialFill = partialTrigger;
    }
    return finish({ price: target, reason: "target", at: bar.time });
  }

  const elapsed = bar.time + (bar.durationMs ?? profile.barMs) - state.filledAt;
  if (profile.timeStopBars != null && !state.reached1R && elapsed >= profile.timeStopBars * profile.barMs) {
    return finish({ price: bar.close, reason: "time", at: bar.time });
  }
  if (profile.maxHoldBars != null && elapsed >= profile.maxHoldBars * profile.barMs) {
    return finish({ price: bar.close, reason: "time", at: bar.time });
  }
  return { state, stopMoved, partialFill, close: null };
}
