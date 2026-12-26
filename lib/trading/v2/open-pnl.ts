import { markR } from "./signal-row.ts";
import { JOURNEY, type JourneyResult } from "./stake.ts";

/** Fields needed to value a running signal inside the reference account. */
export type OpenRow = {
  status: string; side: "LONG" | "SHORT"; entry: number; stop: number;
  signalAt: string; filledAt: string | null;
  partialPrice?: number | null; partialFraction?: number | null;
};

/** Account balance when the signal was entered (same risk basis as the journey). */
export function entryBalance(signal: Pick<OpenRow, "signalAt" | "filledAt">, account: Pick<JourneyResult, "start" | "curve">): number | null {
  const entered = Date.parse(signal.filledAt ?? signal.signalAt ?? "");
  if (!Number.isFinite(entered)) return null;
  let balance = account.start;
  for (const point of account.curve) if (Date.parse(point.at) <= entered) balance = point.equity;
  return Math.max(0, balance);
}

/**
 * Open result of one running signal. Locked partial profit and floating profit are kept
 * apart; both stay outside the closed-only journey balance.
 */
export function openPnl(signal: OpenRow, price: number | null | undefined, balance: number | null) {
  if (signal.status !== "OPEN" || price == null || !Number.isFinite(price) || balance == null || !Number.isFinite(balance)) return null;
  const r = markR(signal, price);
  if (r == null || !Number.isFinite(r)) return null;
  const risk = balance * JOURNEY.riskPct / 100;
  const total = r * risk;
  let partial = 0;
  if (signal.partialPrice != null) {
    const partialR = markR({ ...signal, partialPrice: null }, signal.partialPrice);
    if (partialR == null) return null;
    const fraction = signal.partialFraction == null ? 0.5 : Math.min(1, Math.max(0, signal.partialFraction));
    partial = partialR * fraction * risk;
  }
  if (![total, partial].every(Number.isFinite)) return null;
  return { r, total, partial, floating: total - partial };
}

/** Running signals the viewer cannot open, as totals only. `pnl` is null when a price is missing. */
export type LockedOpen = { count: number; pnl: number | null };
export type LockedOpenByMarket = { crypto: LockedOpen; gold: LockedOpen };
export type ValuedOpen = { id: string; gold: boolean; pnl: number | null };

/** Totals are rounded to $5 so the hidden entry and stop cannot simply be read back from them. */
export function sumLocked(rows: readonly ValuedOpen[], readable: ReadonlySet<string>): LockedOpenByMarket {
  const total = (gold: boolean): LockedOpen => {
    const mine = rows.filter(r => r.gold === gold && !readable.has(r.id));
    if (mine.some(r => r.pnl === null)) return { count: mine.length, pnl: null };
    return { count: mine.length, pnl: Math.round(mine.reduce((sum, r) => sum + r.pnl!, 0) / 5) * 5 + 0 };
  };
  return { crypto: total(false), gold: total(true) };
}
