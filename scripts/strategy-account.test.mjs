import test from "node:test";
import assert from "node:assert/strict";
import { strategyAccount, strategySnapshot } from "../lib/trading/v2/strategy-account.ts";

const trade = (id, engine, resultR, source = "live", day = "03") => ({
  id, engine, resultR, source, status: resultR > 0 ? "WIN" : "LOSS",
  signalAt: `2026-12-${day}T01:00:00Z`, filledAt: `2026-12-${day}T01:00:00Z`,
  closedAt: `2026-12-${day}T02:00:00Z`,
});

test("strategy account includes prior replay equity, separates markets and excludes archived engines", () => {
  const trx = trade("trx", "swing-4h", 1.9, "live", "04");
  const live = [trx, trade("retired", "intraday-15m", 100), trade("gold", "gold-grid", 5)];
  const replay = [trade("crypto-replay", "trend-d1", 46.66666666666667, "replay"),
    trade("retired-gold", "gold-scalp-5m", 100, "replay")];
  const model = strategyAccount(live, replay);
  assert.equal(model.history.length, 3);
  assert.equal(Math.round(model.jc.byId.get("trx")), 836);
  assert.equal(model.jg.byId.get("gold"), 1500);
  assert.equal(model.jg.byId.has("trx"), false);
  assert.equal(model.jc.byId.has("retired"), false);
});

test("live source takes priority over overlapping replay IDs and only closed replays enter the model", () => {
  const live = [trade("a", "swing-4h", 1)];
  const replay = [trade("a", "swing-4h", 10, "replay"),
    {...trade("open", "swing-4h", 2, "replay"), status: "OPEN"}];
  const model = strategyAccount(live, replay);
  assert.equal(model.history.length, 1);
  assert.equal(model.jc.byId.get("a"), 300);
});

test("model snapshot uses the same closed equity as share cards even with limited subscriber history", () => {
  const btc = trade("btc", "swing-4h", 2.21, "live", "04");
  const closed = [btc, trade("other", "trend-d1", 3, "live", "03")];
  const replay = [trade("replay", "trend-d1", 40, "replay", "02")];
  const card = strategyAccount(closed, replay);
  const detailed = { ...btc, resultR: 99, reasons: ["keep detail"] };
  const stale = { ...btc, status: "OPEN" };
  const onlyFeed = trade("awaiting-snapshot", "trend-d1", 20, "live", "05");
  const screen = strategySnapshot([detailed, onlyFeed], closed, replay);
  const screen2 = strategySnapshot([stale], closed, replay);
  assert.equal(screen.jc.byId.get("btc"), card.jc.byId.get("btc"));
  assert.equal(screen2.jc.byId.get("btc"), card.jc.byId.get("btc"));
  assert.equal(screen.history.find(s => s.id === "btc").reasons[0], "keep detail");
  assert.equal(screen.history.find(s => s.id === "btc").resultR, 2.21);
  assert.equal(screen.history.some(s => s.id === "awaiting-snapshot"), false);
});

test("duplicate replay pages are counted once", () => {
  const r = trade("r", "trend-d1", 1, "replay");
  const account = strategyAccount([], [r, r]);
  assert.equal(account.history.length, 1);
  assert.equal(account.jc.pnl, 300);
});
