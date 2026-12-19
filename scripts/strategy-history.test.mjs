import test from "node:test";
import assert from "node:assert/strict";
import { historicalClosed, mergeStrategyClosed, toPublicStrategyRecord } from "../lib/trading/v2/strategy-book.ts";
import { presentJournalNote } from "../lib/trading/v2/journal.ts";
import { journey } from "../lib/trading/v2/stake.ts";
import { strategyAccount } from "../lib/trading/v2/strategy-account.ts";

const row = (id, engine, resultR, extra = {}) => ({
  id, symbol: "BTCUSDT", timeframe: "4h", side: "LONG", entry: 100, stop: 90,
  take_profit: 120, take_profit_2: null, leverage: 1, status: resultR > 0 ? "WIN" : "LOSS",
  signal_at: "signal_at" in extra ? extra.signal_at : "2026-12-03T00:00:00Z",
  filled_at: "filled_at" in extra ? extra.filled_at : "2026-12-03T00:00:00Z",
  closed_at: "closed_at" in extra ? extra.closed_at : "2026-12-03T02:00:00Z",
  exit_price: 110, result_r: resultR, result_pct: 1, engine,
});

test("merged history keeps active engines once, live ids win, and splits markets", () => {
  const live = [
    row("live", "swing-4h", 1, { closed_at: "2026-12-10T00:00:00Z" }),
    row("same", "trend-d1", 2, { closed_at: "2026-12-09T00:00:00Z" }),
    row("retired", "intraday-15m", 50),
    row("old", "alpha-v1", 9, { closed_at: "2026-11-01T00:00:00Z" }),
  ];
  const historical = [
    row("hist", "trend-d1", 3, { closed_at: "2026-08-01T00:00:00Z", signal_at: "2026-07-01T00:00:00Z" }),
    row("same", "trend-d1", 99, { closed_at: "2026-08-02T00:00:00Z" }),
    row("gold", "gold-grid", 1, { closed_at: "2026-08-03T00:00:00Z" }),
    row("retired-gold", "gold-scalp-5m", 40),
    row("open-hist", "swing-4h", 1, { filled_at: null }),
  ];
  const merged = mergeStrategyClosed(live, historical);
  assert.deepEqual(merged.map(r => r.id), ["live", "same", "gold", "hist"]);
  assert.equal(merged.find(r => r.id === "same").result_r, 2);
  assert.equal(historicalClosed(historical).some(r => r.id === "open-hist"), false);
  const book = toPublicStrategyRecord(live, historical);
  assert.deepEqual(book.crypto.map(r => r.id), ["live", "same", "hist"]);
  assert.deepEqual(book.gold.map(r => r.id), ["gold"]);
  assert.deepEqual(book.archive.map(r => r.id), ["old"]);
});

test("public journey dollars match the signals account for the same closed book", () => {
  const live = [row("live", "swing-4h", 1, { closed_at: "2026-12-10T00:00:00Z", signal_at: "2026-12-10T00:00:00Z" })];
  const historical = [row("hist", "trend-d1", 2, { closed_at: "2026-08-01T00:00:00Z", signal_at: "2026-07-01T00:00:00Z" })];
  const merged = mergeStrategyClosed(live, historical);
  const trip = journey(merged.map(r => ({
    id: r.id, resultR: Number(r.result_r), filledAt: r.filled_at, closedAt: r.closed_at, signalAt: r.signal_at,
  })));
  const account = strategyAccount(
    live.map(r => ({ id: r.id, engine: r.engine, resultR: r.result_r, source: "live", status: "WIN", signalAt: r.signal_at, filledAt: r.filled_at, closedAt: r.closed_at })),
    historical.map(r => ({ id: r.id, engine: r.engine, resultR: r.result_r, source: "replay", status: "WIN", signalAt: r.signal_at, filledAt: r.filled_at, closedAt: r.closed_at })),
  );
  assert.equal(trip.equity, account.jc.equity);
  assert.equal(trip.byId.get("hist"), account.jc.byId.get("hist"));
  assert.equal(trip.byId.get("live"), account.jc.byId.get("live"));
});

test("old journal history notes lose the import label", () => {
  const raw = "SIMULASI (backtest, bukan trade live) · Crypto · 1.20R. Ukuran: risiko 1% dari saldo journey simulasi $30.000. Exit = harga efektif, sebelum biaya.";
  const note = presentJournalNote(raw);
  assert.equal(note, "Hidden Alpha · Crypto · 1.20R. Ukuran: risiko 1% dari saldo akun acuan $30.000. Exit = harga efektif, sebelum biaya.");
  assert.equal(presentJournalNote(note), note);
  assert.doesNotMatch(note, /simulasi|backtest|SIMULASI/i);
});
