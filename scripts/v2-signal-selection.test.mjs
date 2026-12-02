import test from "node:test";
import assert from "node:assert/strict";
import { selectSignals, htfAllows } from "../lib/trading/v2/signal-selection.ts";

const c = (symbol, side, confidence, htfBias = side === "LONG" ? "BULLISH" : "BEARISH", timeframe = "15m") =>
  ({ symbol, side, confidence, htfBias, timeframe });

test("htfAllows modes", () => {
  assert.equal(htfAllows("LONG", "BULLISH", "strict"), true);
  assert.equal(htfAllows("LONG", "NEUTRAL", "strict"), false);
  assert.equal(htfAllows("LONG", "NEUTRAL", "not-opposed"), true);
  assert.equal(htfAllows("LONG", "BEARISH", "not-opposed"), false);
  assert.equal(htfAllows("SHORT", null, "not-opposed"), false);
  assert.equal(htfAllows("SHORT", "BULLISH", "off"), true);
});

test("five same-side candidates are capped to the two most confident", () => {
  const { selected, rejected } = selectSignals(
    [c("ETHUSDT", "SHORT", 60), c("SOLUSDT", "SHORT", 80), c("XRPUSDT", "SHORT", 70), c("DOTUSDT", "SHORT", 58), c("AVAXUSDT", "SHORT", 66)],
    [],
  );
  assert.deepEqual(selected.map(s => s.symbol), ["SOLUSDT", "XRPUSDT"]);
  assert.equal(rejected.length, 3);
});

test("existing active signals consume the side budget", () => {
  const { selected } = selectSignals([c("ETHUSDT", "SHORT", 90), c("BTCUSDT", "LONG", 60)], [{ symbol: "SOLUSDT", side: "SHORT" }, { symbol: "XRPUSDT", side: "SHORT" }]);
  assert.deepEqual(selected.map(s => s.symbol), ["BTCUSDT"]);
});

test("higher timeframe disagreement and busy symbols are rejected", () => {
  const { selected, rejected } = selectSignals(
    [c("ETHUSDT", "SHORT", 90, "BULLISH"), c("SOLUSDT", "LONG", 70, "NEUTRAL"), c("BNBUSDT", "LONG", 80)],
    [{ symbol: "BNBUSDT", side: "LONG" }],
  );
  assert.equal(selected.length, 0);
  assert.match(rejected.find(r => r.symbol === "ETHUSDT").reason, /BULLISH/);
  assert.match(rejected.find(r => r.symbol === "BNBUSDT").reason, /active/);
});

test("1h is preferred over 15m for the same symbol", () => {
  const { selected } = selectSignals([c("ETHUSDT", "LONG", 90, "BULLISH", "15m"), c("ETHUSDT", "LONG", 60, "BULLISH", "1h")], []);
  assert.equal(selected.length, 1);
  assert.equal(selected[0].timeframe, "1h");
});
