/**
 * After a MISSED or EXPIRED cancel, the same engine does not republish the
 * same symbol and direction until one validity window has passed.
 * Intraday: 4×15m = 1 hour. Swing: 3×4h = 12 hours.
 * SL_BEFORE_ENTRY is a different invalidation and does not start this clock.
 * Trend is published already filled, so it has no window.
 */

import { barMsFor } from "./pending-validity.ts";

export const REPUBLISH_COOLDOWN = {
  reasons: ["MISSED", "EXPIRED"] as const,
  candles: {
    "intraday-15m": 4,
    "swing-4h": 3,
  },
} as const;

export type CooldownEngine = keyof typeof REPUBLISH_COOLDOWN.candles;

export type CancelStamp = {
  symbol: string;
  side: "LONG" | "SHORT";
  engine: string;
  reason: string | null;
  /** When the cancel was written, ms. */
  closedAt: number;
};

export function cooldownMs(engine: string): number | null {
  const candles = REPUBLISH_COOLDOWN.candles[engine as CooldownEngine];
  const bar = barMsFor(engine);
  if (candles == null || bar == null) return null;
  return candles * bar;
}

export function republishBlocked(
  recent: readonly CancelStamp[],
  candidate: { symbol: string; side: "LONG" | "SHORT"; engine: string },
  now: number,
): boolean {
  const windowMs = cooldownMs(candidate.engine);
  if (windowMs == null) return false;
  return recent.some(c =>
    c.engine === candidate.engine
    && c.symbol === candidate.symbol
    && c.side === candidate.side
    && (REPUBLISH_COOLDOWN.reasons as readonly string[]).includes(c.reason ?? "")
    && Number.isFinite(c.closedAt)
    && now >= c.closedAt
    && now - c.closedAt < windowMs
  );
}
