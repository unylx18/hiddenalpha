/**
 * Resolves what happened to a signal after it was published, from closed candles:
 * when the entry was filled, and whether take-profit or stop-loss was reached first.
 *
 * Conservative by design:
 * - only fully closed candles are used;
 * - if stop and target fall inside the same candle the order is unknown, so it
 *   counts as a LOSS and is flagged `ambiguous`;
 * - in the candle that fills the entry only the stop is checked (a target in that
 *   same candle may have printed before the fill).
 */
export type SignalStatus = "PENDING" | "OPEN" | "WIN" | "LOSS" | "EXPIRED" | "TIMEOUT";

export type LifecycleCandle = { openTime: number; high: number; low: number; close: number };

export type LifecycleSignal = {
  side: "LONG" | "SHORT";
  entry: number;
  stop: number;
  takeProfit: number;
  /** Close time of the bar that produced the signal (ms). */
  signalAt: number;
};

export type LifecycleOptions = {
  /** Interval of the candles passed in (ms). */
  candleMs: number;
  /** Signal timeframe (ms), used for the entry window and max hold. */
  barMs: number;
  /** Entry must fill within this many signal bars, otherwise EXPIRED. */
  entryWindowBars: number;
  /** An open trade closes at market (TIMEOUT) after this many signal bars. */
  maxHoldBars: number;
};

export const DEFAULT_LIFECYCLE: Omit<LifecycleOptions, "candleMs" | "barMs"> = {
  entryWindowBars: 3,
  maxHoldBars: 48,
};

export type LifecycleResult = {
  status: SignalStatus;
  filledAt: number | null;
  closedAt: number | null;
  exitPrice: number | null;
  resultR: number | null;
  resultPct: number | null;
  ambiguous: boolean;
};

function outcome(sig: LifecycleSignal, exit: number) {
  const dir = sig.side === "LONG" ? 1 : -1;
  const risk = Math.abs(sig.entry - sig.stop);
  return {
    resultR: risk > 0 ? Number((((exit - sig.entry) * dir) / risk).toFixed(3)) : null,
    resultPct: Number((((exit - sig.entry) * dir / sig.entry) * 100).toFixed(4)),
  };
}

export function resolveSignal(
  sig: LifecycleSignal, candles: readonly LifecycleCandle[], now: number, opts: LifecycleOptions
): LifecycleResult {
  const long = sig.side === "LONG";
  const closed = candles
    .filter(c => c.openTime >= sig.signalAt && c.openTime + opts.candleMs <= now)
    .slice().sort((a, b) => a.openTime - b.openTime);

  const entryDeadline = sig.signalAt + opts.entryWindowBars * opts.barMs;
  let filledAt: number | null = null;

  for (const c of closed) {
    const stopHit = long ? c.low <= sig.stop : c.high >= sig.stop;
    const tpHit = long ? c.high >= sig.takeProfit : c.low <= sig.takeProfit;

    if (filledAt === null) {
      if (c.openTime >= entryDeadline) break;
      if (c.low <= sig.entry && sig.entry <= c.high) {
        filledAt = c.openTime;
        if (stopHit) {
          return { status: "LOSS", filledAt, closedAt: c.openTime, exitPrice: sig.stop, ...outcome(sig, sig.stop), ambiguous: true };
        }
      }
      continue;
    }

    if (filledAt + opts.maxHoldBars * opts.barMs <= c.openTime) {
      return { status: "TIMEOUT", filledAt, closedAt: c.openTime, exitPrice: c.close, ...outcome(sig, c.close), ambiguous: false };
    }
    if (stopHit && tpHit) {
      return { status: "LOSS", filledAt, closedAt: c.openTime, exitPrice: sig.stop, ...outcome(sig, sig.stop), ambiguous: true };
    }
    if (stopHit) return { status: "LOSS", filledAt, closedAt: c.openTime, exitPrice: sig.stop, ...outcome(sig, sig.stop), ambiguous: false };
    if (tpHit) return { status: "WIN", filledAt, closedAt: c.openTime, exitPrice: sig.takeProfit, ...outcome(sig, sig.takeProfit), ambiguous: false };
  }

  const empty = { closedAt: null, exitPrice: null, resultR: null, resultPct: null, ambiguous: false };
  if (filledAt !== null) return { status: "OPEN", filledAt, ...empty };
  if (now >= entryDeadline) return { status: "EXPIRED", filledAt: null, ...empty, closedAt: entryDeadline };
  return { status: "PENDING", filledAt: null, ...empty };
}

/** Suggested max leverage so a stop-out costs about `marginLossPct` of the margin. */
export function suggestedLeverage(entry: number, stop: number, marginLossPct = 10, cap = 20): number {
  const stopPct = (Math.abs(entry - stop) / entry) * 100;
  if (!(stopPct > 0)) return 1;
  return Math.max(1, Math.min(cap, Math.floor(marginLossPct / stopPct)));
}
