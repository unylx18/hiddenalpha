import { isClosedStatus } from "./closed-trade.ts";
import { ACTIVE_CRYPTO_ENGINES, ACTIVE_GOLD_ENGINES, isGoldEngine, type FeedSignal } from "./signal-feed.ts";
import { journey } from "./stake.ts";

// Use the same engine allowlist as the Signals category tabs. Retired/unknown engines
// remain archived, but never enter the strategy account or its displayed history.
export const ACTIVE_MODEL_ENGINES = [...ACTIVE_CRYPTO_ENGINES, ...ACTIVE_GOLD_ENGINES];
const activeModelEngines = new Set<string>(ACTIVE_MODEL_ENGINES);
export const inModel = (s: { engine: string }) => activeModelEngines.has(s.engine);

export function strategyAccount(live: readonly FeedSignal[], historical: readonly FeedSignal[]) {
  const ids = new Set<string>();
  const unique = (s: FeedSignal) => { if (ids.has(s.id)) return false; ids.add(s.id); return true; };
  const replay = historical.filter(s => s.source === "replay" && isClosedStatus(s.status));
  const history = [...live, ...replay].filter(unique).filter(inModel)
    .sort((a, b) => Date.parse(b.signalAt) - Date.parse(a.signalAt) || a.id.localeCompare(b.id));
  const cryptoRows = history.filter(s => !isGoldEngine(s.engine));
  const goldRows = history.filter(s => isGoldEngine(s.engine));
  return { history, cryptoRows, goldRows, jc: journey(cryptoRows), jg: journey(goldRows) };
}

// Closed rows in the public model snapshot are authoritative for P&L, regardless
// of which live rows a subscriber can view. Keep richer authorized detail fields.
export function strategySnapshot(liveFeed: readonly FeedSignal[], closed: readonly FeedSignal[], replay: readonly FeedSignal[]) {
  const details = new Map(liveFeed.map(s => [s.id, s]));
  const closedIds = new Set(closed.map(s => s.id));
  const closedRows = closed.map(s => {
    const detail = details.get(s.id);
    if (!detail) return s;
    return { ...detail, status: s.status, signalAt: s.signalAt, filledAt: s.filledAt,
      closedAt: s.closedAt, resultR: s.resultR, resultPct: s.resultPct ?? detail.resultPct,
      exitPrice: s.exitPrice, engine: s.engine, source: s.source };
  });
  const active = liveFeed.filter(s => !isClosedStatus(s.status) && !closedIds.has(s.id));
  return strategyAccount([...closedRows, ...active], replay);
}
