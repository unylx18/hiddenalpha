import assert from "node:assert/strict";
import test from "node:test";
import { closedTradeView, formatR, isClosedStatus } from "../lib/trading/v2/closed-trade.ts";

test("only WIN, LOSS and TIMEOUT are closed", () => {
  for (const s of ["WIN", "LOSS", "TIMEOUT"]) assert.equal(isClosedStatus(s), true);
  for (const s of ["PENDING", "OPEN", "EXPIRED", "", null]) assert.equal(isClosedStatus(s), false);
});

test("a closed row keeps exit price, time, R and percent", () => {
  const v = closedTradeView({
    status: "LOSS", exitPrice: 5.4528, closedAt: "2026-12-03T22:00:00.000Z", resultR: -0.27, resultPct: -1.68,
  });
  assert.equal(v.closed, true);
  assert.equal(v.exitPrice, 5.4528);
  assert.equal(v.closedAt, "2026-12-03T22:00:00.000Z");
  assert.equal(v.resultR, -0.27);
  assert.equal(v.resultPct, -1.68);
});

test("an open or expired row does not invent an exit", () => {
  const open = closedTradeView({ status: "OPEN", exitPrice: 1, closedAt: "x", resultR: 0.4, resultPct: 1 });
  assert.equal(open.closed, false);
  assert.equal(open.exitPrice, null);
  assert.equal(open.resultR, null);
  const expired = closedTradeView({ status: "EXPIRED", exitPrice: null, closedAt: "x", resultR: null, resultPct: null });
  assert.equal(expired.closed, false);
});

test("formatR uses a sign and the R suffix", () => {
  assert.equal(formatR(1.2), "+1,20R");
  assert.equal(formatR(-0.4), "-0,40R");
  assert.equal(formatR(null), "—");
});
