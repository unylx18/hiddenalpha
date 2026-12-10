import { isClosedStatus } from "./closed-trade.ts";
import { isGoldEngine, type FeedSignal } from "./signal-feed.ts";
import { journey } from "./stake.ts";

// Archived strategies are retained but excluded from the displayed strategy account.
const ARCHIVED_MODEL_ENGINES = new Set(["gold-scalp-5m", "intraday-15m"]);
export const inModel = (s: { engine: string }) => !ARCHIVED_MODEL_ENGINES.has(s.engine);

export function strategyAccount(live: readonly FeedSignal[], historical: readonly FeedSignal[]) {
  const ids = new Set(live.map(s => s.id));
  const replay = historical.filter(s => s.source === "replay" && isClosedStatus(s.status) && !ids.has(s.id));
  const history = [...live, ...replay].filter(inModel)
    .sort((a, b) => Date.parse(b.signalAt) - Date.parse(a.signalAt) || a.id.localeCompare(b.id));
  const cryptoRows = history.filter(s => !isGoldEngine(s.engine));
  const goldRows = history.filter(s => isGoldEngine(s.engine));
  return { history, cryptoRows, goldRows, jc: journey(cryptoRows), jg: journey(goldRows) };
}
