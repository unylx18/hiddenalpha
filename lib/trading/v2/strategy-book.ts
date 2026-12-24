import type { ClosedSignal } from "../../track-record.ts";
import { isCryptoEngine, isGoldEngine } from "./signal-feed.ts";
import { inModel } from "./strategy-account.ts";

/** Closed rows from the reconstructed history. Same filter the strategy account uses. */
export function historicalClosed(rows: readonly ClosedSignal[]): ClosedSignal[] {
  return rows.filter(r => r.filled_at && r.closed_at && r.result_r !== null && inModel({ engine: r.engine ?? "" }));
}

/**
 * One continuous closed book: live results for engines that still publish, plus the
 * reconstructed history for those same engines. Live ids win if both tables share one.
 */
export function mergeStrategyClosed(live: readonly ClosedSignal[], historical: readonly ClosedSignal[]): ClosedSignal[] {
  const ids = new Set<string>();
  const out: ClosedSignal[] = [];
  for (const r of live) {
    if (!r.closed_at || !inModel({ engine: r.engine ?? "" }) || ids.has(r.id)) continue;
    ids.add(r.id);
    out.push(r);
  }
  for (const r of historicalClosed(historical)) {
    if (ids.has(r.id)) continue;
    ids.add(r.id);
    out.push({ ...r, origin: "backtest" });
  }
  return out.sort((a, b) => (Date.parse(b.closed_at ?? "") || 0) - (Date.parse(a.closed_at ?? "") || 0) || a.id.localeCompare(b.id));
}

export type PublicStrategyRecord = {
  /** Active crypto engines, reconstructed history then live, newest close first. */
  crypto: ClosedSignal[];
  /** Active gold engines, same continuous book. */
  gold: ClosedSignal[];
  /** Retired alpha-v1 live rows. Not part of either reference account. */
  archive: ClosedSignal[];
};

export function toPublicStrategyRecord(live: readonly ClosedSignal[], historical: readonly ClosedSignal[]): PublicStrategyRecord {
  const merged = mergeStrategyClosed(live, historical);
  return {
    crypto: merged.filter(r => isCryptoEngine(r.engine ?? "")),
    gold: merged.filter(r => isGoldEngine(r.engine ?? "")),
    archive: live.filter(r => (r.engine ?? "alpha-v1") === "alpha-v1"),
  };
}
