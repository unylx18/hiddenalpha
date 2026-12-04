import assert from "node:assert/strict";
import test from "node:test";
import { CORRELATION, correlationAllows } from "../lib/trading/v2/correlation-cap.ts";

const majors = ["BTCUSDT", "ETHUSDT", "ETCUSDT"];

test("the default cap is 3 and the owner majors are the group", () => {
  assert.equal(CORRELATION.maxSameDirection, 3);
  for (const s of ["BTCUSDT", "ETHUSDT", "ETCUSDT", "ATOMUSDT", "AVAXUSDT", "TRXUSDT", "XRPUSDT"]) {
    assert.ok(CORRELATION.groups.majors.includes(s));
  }
});

test("a fourth major in the same direction is refused; the other direction is not", () => {
  const open = majors.map(symbol => ({ symbol, side: "SHORT" }));
  assert.equal(correlationAllows(open, { symbol: "TRXUSDT", side: "SHORT" }), false);
  assert.equal(correlationAllows(open, { symbol: "TRXUSDT", side: "LONG" }), true);
});

test("a coin outside the group is not blocked by the majors", () => {
  const open = majors.map(symbol => ({ symbol, side: "SHORT" }));
  assert.equal(correlationAllows(open, { symbol: "ALGOUSDT", side: "SHORT" }), true);
});

test("two shorts still allow a third", () => {
  const open = [{ symbol: "BTCUSDT", side: "SHORT" }, { symbol: "ETHUSDT", side: "SHORT" }];
  assert.equal(correlationAllows(open, { symbol: "XRPUSDT", side: "SHORT" }), true);
});
