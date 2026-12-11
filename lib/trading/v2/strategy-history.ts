import { getClosedSignals, type ClosedSignal } from "@/lib/track-record";
import { getSimSignals } from "@/lib/sim-record";
import { toFeedSignal, type SignalRow } from "./signal-feed";
import { ACTIVE_MODEL_ENGINES, inModel } from "./strategy-account";

function mapClosed(r: ClosedSignal, source: "live" | "replay") {
  return toFeedSignal({
    ...r, take_profit_2: r.take_profit_2 ?? null, leverage: r.leverage ?? 1,
    confidence: 0, ambiguous: false, source, reasons: [], result_pct: r.result_pct ?? null,
  } as SignalRow);
}

export async function getStrategyReplay() {
  const rows = await getSimSignals(ACTIVE_MODEL_ENGINES);
  if (rows === null) return null;
  return rows.filter(r => r.filled_at && r.closed_at && r.result_r !== null &&
    inModel({ engine: r.engine ?? "" }))
    .map(r => mapClosed(r, "replay"));
}

// Same complete, public closed snapshot for Signals and its PNG cards.
// Do not silently construct a live-only or replay-only balance on fetch failure.
export async function getStrategyClosedHistory() {
  const [rows, replay] = await Promise.all([getClosedSignals(), getStrategyReplay()]);
  if (rows === null || replay === null) return null;
  const closed = rows.filter(r => inModel({ engine: r.engine ?? "" }))
    .map(r => mapClosed(r, "live"));
  return { closed, replay };
}
