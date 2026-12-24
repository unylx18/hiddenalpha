import { getClosedSignals, type ClosedSignal } from "@/lib/track-record";
import { getSimSignals } from "@/lib/sim-record";
import { toFeedSignal, type SignalRow } from "./signal-feed";
import { ACTIVE_MODEL_ENGINES, inModel } from "./strategy-account";
import { historicalClosed, toPublicStrategyRecord, type PublicStrategyRecord } from "./strategy-book";

export { historicalClosed, mergeStrategyClosed, toPublicStrategyRecord, type PublicStrategyRecord } from "./strategy-book";

function mapClosed(r: ClosedSignal, source: "live" | "replay") {
  return toFeedSignal({
    ...r, take_profit_2: r.take_profit_2 ?? null, leverage: r.leverage ?? 1,
    confidence: 0, ambiguous: false, source, reasons: [], result_pct: r.result_pct ?? null,
  } as SignalRow);
}

// Same complete closed snapshot for the public track record, Signals, and PNG cards.
// Do not silently construct a live-only or history-only balance on fetch failure.
async function loadStrategySources(): Promise<{ live: ClosedSignal[]; historical: ClosedSignal[] } | null> {
  const [live, historical] = await Promise.all([getClosedSignals(), getSimSignals(ACTIVE_MODEL_ENGINES)]);
  if (live === null || historical === null) return null;
  return { live, historical };
}

export async function getPublicStrategyRecord(): Promise<PublicStrategyRecord | null> {
  const sources = await loadStrategySources();
  return sources ? toPublicStrategyRecord(sources.live, sources.historical) : null;
}

export async function getStrategyClosedHistory() {
  const sources = await loadStrategySources();
  if (sources === null) return null;
  const closed = sources.live.filter(r => r.closed_at && inModel({ engine: r.engine ?? "" })).map(r => mapClosed(r, "live"));
  const replay = historicalClosed(sources.historical).map(r => mapClosed(r, "replay"));
  return { closed, replay };
}
