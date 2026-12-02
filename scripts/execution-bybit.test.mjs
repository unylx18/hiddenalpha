import assert from "node:assert/strict";
import test from "node:test";
import { createHmac } from "node:crypto";
import { buildMarketOrderBody, bybitHeaders, floorToStep, resolveBybitEnv, signBybit } from "../lib/execution/bybit-order.ts";

test("mainnet needs both explicit flags; everything else is testnet", () => {
  assert.equal(resolveBybitEnv({}), "testnet");
  assert.equal(resolveBybitEnv({ BYBIT_ENV: "mainnet" }), "testnet");
  assert.equal(resolveBybitEnv({ HIDDENALPHA_ALLOW_LIVE_TRADING: "true" }), "testnet");
  assert.equal(resolveBybitEnv({ BYBIT_ENV: "mainnet", HIDDENALPHA_ALLOW_LIVE_TRADING: "true" }), "mainnet");
});

test("signature follows the v5 recipe", () => {
  const expected = createHmac("sha256", "sec").update("1700000000000" + "key" + "5000" + '{"a":1}').digest("hex");
  assert.equal(signBybit("sec", "1700000000000", "key", "5000", '{"a":1}'), expected);
  const h = bybitHeaders("key", "sec", '{"a":1}', 1700000000000);
  assert.equal(h["X-BAPI-SIGN"], expected);
  assert.equal(h["X-BAPI-SIGN-TYPE"], "2");
});

test("quantity rounds down to the step", () => {
  assert.equal(floorToStep(0.0197, 0.001), 0.019);
  assert.equal(floorToStep(12.99, 1), 12);
  assert.equal(floorToStep(0.3, 0.1), 0.3);
});

test("market order body carries TP/SL and maps side", () => {
  const b = buildMarketOrderBody({ symbol: "BTCUSDT", side: "LONG", qty: 0.0197, stopLoss: 59000.04, takeProfit: 62500.06, referencePrice: 60000 }, 0.001, 0.1, "ha-test");
  assert.deepEqual(
    [b.side, b.qty, b.stopLoss, b.takeProfit, b.category, b.orderType, b.orderLinkId],
    ["Buy", "0.019", "59000.0", "62500.1", "linear", "Market", "ha-test"]);
});

test("rejects wrong-side stops, bad symbols and dust quantity", () => {
  const ok = { symbol: "BTCUSDT", side: "SHORT", qty: 1, stopLoss: 61000, takeProfit: 59000, referencePrice: 60000 };
  assert.doesNotThrow(() => buildMarketOrderBody(ok, 0.001, 0.1));
  assert.throws(() => buildMarketOrderBody({ ...ok, stopLoss: 59500 }, 0.001, 0.1));
  assert.throws(() => buildMarketOrderBody({ ...ok, symbol: "XAUUSD" }, 0.001, 0.1));
  assert.throws(() => buildMarketOrderBody({ ...ok, qty: 0.0004 }, 0.001, 0.1));
});
