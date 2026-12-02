/**
 * Portfolio-level filters applied after the per-symbol signal plan.
 *
 * Crypto majors move together: five SHORTs published on the same candle are
 * effectively one bet that loses five times. Two guards keep the feed honest:
 *  1. Higher-timeframe alignment: a 15m signal needs the 1h bias on its side,
 *     a 1h signal needs the 4h bias on its side.
 *  2. Same-direction cap: at most `maxSameSide` LONG (or SHORT) signals may be
 *     active at once; the highest-confidence candidates win the free slots.
 */
export type Bias = "BULLISH" | "BEARISH" | "NEUTRAL";
export type Side = "LONG" | "SHORT";
export type HtfMode = "strict" | "not-opposed" | "off";

export type Candidate = {
  symbol: string;
  timeframe: string;
  side: Side;
  confidence: number;
  htfBias: Bias | null;
};

export type SelectionOptions = {
  maxSameSide: number;
  htfMode: HtfMode;
  preferTimeframe: string;
};

export const DEFAULT_SELECTION: SelectionOptions = { maxSameSide: 2, htfMode: "strict", preferTimeframe: "1h" };

export const HIGHER_TIMEFRAME: Record<string, string> = { "5m": "15m", "15m": "1h", "1h": "4h", "4h": "1d" };

export function htfAllows(side: Side, htfBias: Bias | null, mode: HtfMode): boolean {
  if (mode === "off") return true;
  const wanted: Bias = side === "LONG" ? "BULLISH" : "BEARISH";
  if (mode === "strict") return htfBias === wanted;
  const opposed: Bias = side === "LONG" ? "BEARISH" : "BULLISH";
  return htfBias !== null && htfBias !== opposed;
}

export function selectSignals<T extends Candidate>(
  candidates: T[],
  active: { symbol: string; side: Side }[],
  options: SelectionOptions = DEFAULT_SELECTION,
): { selected: T[]; rejected: (T & { reason: string })[] } {
  const rejected: (T & { reason: string })[] = [];
  const busy = new Set(active.map(a => a.symbol));
  const bySymbol = new Map<string, T>();

  for (const c of candidates) {
    if (busy.has(c.symbol)) { rejected.push({ ...c, reason: "symbol already has an active signal" }); continue; }
    if (!htfAllows(c.side, c.htfBias, options.htfMode)) {
      rejected.push({ ...c, reason: `higher timeframe is ${c.htfBias ?? "unavailable"}` });
      continue;
    }
    const prev = bySymbol.get(c.symbol);
    if (!prev) { bySymbol.set(c.symbol, c); continue; }
    const better = c.timeframe === options.preferTimeframe && prev.timeframe !== options.preferTimeframe
      ? true
      : prev.timeframe === options.preferTimeframe && c.timeframe !== options.preferTimeframe
        ? false
        : c.confidence > prev.confidence;
    const loser = better ? prev : c;
    if (better) bySymbol.set(c.symbol, c);
    rejected.push({ ...loser, reason: "another timeframe was preferred for this symbol" });
  }

  const count: Record<Side, number> = { LONG: 0, SHORT: 0 };
  for (const a of active) count[a.side]++;
  const selected: T[] = [];
  const ranked = [...bySymbol.values()].sort((a, b) => b.confidence - a.confidence || a.symbol.localeCompare(b.symbol));
  for (const c of ranked) {
    if (count[c.side] >= options.maxSameSide) {
      rejected.push({ ...c, reason: `${options.maxSameSide} ${c.side} signals already active` });
      continue;
    }
    count[c.side]++;
    selected.push(c);
  }
  return { selected, rejected };
}
