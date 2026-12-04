/**
 * A pending limit is cancelled by price, with the clock only as a fallback.
 * Evaluated on each closed 1-minute candle by the watch job.
 *
 * MISSED: price runs `missedMoveR` toward the target and never trades the entry.
 * SL_BEFORE_ENTRY: the stop prints in a candle that does not contain the entry.
 * EXPIRED: the time cap passes with the entry still untouched.
 * Trend has no extra cap here; it is published already filled.
 */

export const PENDING_VALIDITY = {
  /** Fraction of the initial stop distance. 0.5 means half an R. */
  missedMoveR: 0.5,
  /** Fallback length, in that engine's own candles. */
  timeCapCandles: {
    "intraday-15m": 4,
    "swing-4h": 3,
  },
} as const;

export type CancelReason = "MISSED" | "SL_BEFORE_ENTRY" | "EXPIRED";

export type PendingSide = "LONG" | "SHORT";

export type PendingCandle = {
  high: number;
  low: number;
  /** Open time, ms. */
  time: number;
  durationMs: number;
};

const M15 = 15 * 60_000;
const H4 = 4 * 3_600_000;

export function barMsFor(engine: string): number | null {
  if (engine === "intraday-15m") return M15;
  if (engine === "swing-4h") return H4;
  return null;
}

export function timeCapCandlesFor(engine: string): number | null {
  if (engine === "intraday-15m") return PENDING_VALIDITY.timeCapCandles["intraday-15m"];
  if (engine === "swing-4h") return PENDING_VALIDITY.timeCapCandles["swing-4h"];
  return null;
}

export function pendingDeadline(signalAt: number, engine: string): number | null {
  const bars = timeCapCandlesFor(engine);
  const barMs = barMsFor(engine);
  if (bars == null || barMs == null) return null;
  return signalAt + bars * barMs;
}

/** Price that is `missedMoveR` past entry, in the trade direction. */
export function missedPrice(side: PendingSide, entry: number, stop: number, r = PENDING_VALIDITY.missedMoveR): number {
  const dir = side === "LONG" ? 1 : -1;
  return entry + dir * Math.abs(entry - stop) * r;
}

export function entryTouched(entry: number, candle: { high: number; low: number }): boolean {
  return candle.low <= entry && entry <= candle.high;
}

export function stopTouched(side: PendingSide, stop: number, candle: { high: number; low: number }): boolean {
  return side === "LONG" ? candle.low <= stop : candle.high >= stop;
}

export type PendingStep =
  | { action: "pending" }
  | { action: "cancel"; reason: CancelReason; at: number };

/**
 * One closed candle. Entry touch is not a cancel (the fill path owns it).
 * A candle that contains both the entry and the stop is not SL_BEFORE_ENTRY.
 */
export function stepPending(input: {
  side: PendingSide;
  entry: number;
  stop: number;
  signalAt: number;
  engine: string;
}, candle: PendingCandle): PendingStep {
  const { side, entry, stop, signalAt, engine } = input;
  const end = candle.time + candle.durationMs;
  if (entryTouched(entry, candle)) return { action: "pending" };
  if (stopTouched(side, stop, candle)) return { action: "cancel", reason: "SL_BEFORE_ENTRY", at: end };
  const risk = Math.abs(entry - stop);
  if (risk > 0) {
    const favorable = side === "LONG" ? candle.high : candle.low;
    const dir = side === "LONG" ? 1 : -1;
    if ((dir * (favorable - entry)) / risk >= PENDING_VALIDITY.missedMoveR) {
      return { action: "cancel", reason: "MISSED", at: end };
    }
  }
  const deadline = pendingDeadline(signalAt, engine);
  if (deadline != null && end >= deadline) return { action: "cancel", reason: "EXPIRED", at: deadline };
  return { action: "pending" };
}

/** Clock fallback when no later candle arrived but the cap has passed. */
export function clockExpired(signalAt: number, engine: string, now: number): PendingStep {
  const deadline = pendingDeadline(signalAt, engine);
  if (deadline != null && now >= deadline) return { action: "cancel", reason: "EXPIRED", at: deadline };
  return { action: "pending" };
}

export function cancelReasonLabel(reason: string | null | undefined): string {
  if (reason === "MISSED") return "Harga lari tanpa menyentuh entry";
  if (reason === "SL_BEFORE_ENTRY") return "Stop kena sebelum entry";
  if (reason === "EXPIRED") return "Waktu habis, entry tidak tersentuh";
  return "Tidak tereksekusi";
}

function priceText(v: number): string {
  const n = Math.abs(v);
  const d = n >= 1000 ? 1 : n >= 10 ? 2 : n >= 1 ? 4 : 6;
  return v.toFixed(d);
}

function wibClock(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(iso)).replace(":", ".");
}

/** "Batal jika harga < 92.00 atau > 104.00, atau lewat 11.00 WIB" */
export function pendingValidityText(input: {
  side: PendingSide;
  entry: number;
  stop: number;
  validUntil: string | null;
}): string {
  const miss = missedPrice(input.side, input.entry, input.stop);
  const low = Math.min(input.stop, miss);
  const high = Math.max(input.stop, miss);
  const when = input.validUntil ? wibClock(input.validUntil) : "batas waktu";
  return `Batal jika harga < ${priceText(low)} atau > ${priceText(high)}, atau lewat ${when} WIB`;
}
