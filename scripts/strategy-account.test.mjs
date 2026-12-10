import test from "node:test";
import assert from "node:assert/strict";
import { strategyAccount } from "../lib/trading/v2/strategy-account.ts";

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
