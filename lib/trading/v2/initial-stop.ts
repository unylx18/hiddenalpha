/**
 * Initial stop distance. The tighter of a recent swing and an ATR multiple,
 * then clamped so 1% account risk is neither a dust position nor a stop
 * inside the noise.
 *
 * Swing 4 Jam (26 Dec 2026): 3× ATR, no structure and no cap. The 2.5% cap put 34 of 35 live stops
 * on the cap. Over Mar 2023 – Dec 2026 the wider stop lost less than the capped one in every period,
 * with a much smaller drawdown, but it is still about break-even after costs, not a proven edge.
 * Test: claude/riset-swing-rugi-beruntun-2026-12-26.md. Average stop is ~7.6%, so 1% risk is ~0.13× equity.
 * Floor 0.8% => size stays at most 1.25× equity.
 */
export type Side = "LONG" | "SHORT";

export type StopProfile = {
  atrMultiple: number;
  /** Prior bars for the structure stop. 0 = ATR only. */
  structureLookback: number;
  /** Widened up to this fraction of entry when structure/ATR is tighter than the noise. */
  minStopPct: number;
  /** Tightened down to this fraction of entry. 0 = no cap. */
  maxStopPct: number;
};

export const INITIAL_STOP: Record<"swing-4h" | "intraday-15m" | "trend-d1", StopProfile> = {
  "swing-4h": { atrMultiple: 3, structureLookback: 0, minStopPct: 0.008, maxStopPct: 0 },
  "intraday-15m": { atrMultiple: 1.2, structureLookback: 8, minStopPct: 0.004, maxStopPct: 0.012 },
  "trend-d1": { atrMultiple: 1.5, structureLookback: 10, minStopPct: 0.015, maxStopPct: 0.06 },
};

export type StopChoice = {
  distance: number;
  stop: number;
  basis: "structure" | "atr";
  bound: "raw" | "floor" | "cap";
};

export function initialStop(input: {
  side: Side;
  entry: number;
  atr: number;
  priorBars: readonly { high: number; low: number }[];
  profile: StopProfile;
}): StopChoice {
  const { side, entry, atr, priorBars, profile } = input;
  const look = profile.structureLookback > 0 ? priorBars.slice(-profile.structureLookback) : [];
  const atrDist = Math.max(0, profile.atrMultiple * Math.max(0, atr));
  let struct = Number.POSITIVE_INFINITY;
  if (look.length && entry > 0) {
    struct = side === "LONG"
      ? entry - Math.min(...look.map(b => b.low))
      : Math.max(...look.map(b => b.high)) - entry;
  }
  const structOk = Number.isFinite(struct) && struct > 0;
  const atrOk = atrDist > 0;
  let basis: StopChoice["basis"] = "atr";
  let raw = atrOk ? atrDist : 0;
  if (structOk && (!atrOk || struct <= atrDist)) { raw = struct; basis = "structure"; }
  else if (atrOk) { raw = atrDist; basis = "atr"; }
  const min = entry * profile.minStopPct;
  const max = entry * profile.maxStopPct;
  let distance = raw > 0 ? raw : min;
  let bound: StopChoice["bound"] = raw > 0 ? "raw" : "floor";
  if (distance < min) { distance = min; bound = "floor"; }
  else if (max > 0 && distance > max) { distance = max; bound = "cap"; }
  const dir = side === "LONG" ? 1 : -1;
  return { distance, stop: entry - dir * distance, basis, bound };
}

/** "0,40× modal" at 1% risk for this stop distance. */
export function sizeMultiple(entry: number, stop: number, riskPct = 1): number {
  const dist = entry > 0 ? Math.abs(entry - stop) / entry : 0;
  return dist > 0 ? riskPct / (dist * 100) : 0;
}
