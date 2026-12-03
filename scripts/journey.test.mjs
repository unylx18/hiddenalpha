import test from "node:test";
import assert from "node:assert/strict";
import { JOURNEY, journey } from "../lib/trading/v2/stake.ts";

test("journey compounds: each trade risks 1% of equity at entry", () => {
  const j = journey([
    { id: "a", resultR: 2, filledAt: "2026-12-03T01:00:00Z", closedAt: "2026-12-03T02:00:00Z" },
    { id: "b", resultR: -1, filledAt: "2026-12-03T03:00:00Z", closedAt: "2026-12-03T04:00:00Z" },
  ], 30_000, 1);
  assert.equal(j.byId.get("a"), 600);          // 2R x 1% x 30,000
  assert.equal(j.byId.get("b"), -306);         // -1R x 1% x 30,600
  assert.equal(j.equity, 30_294);
  assert.equal(j.curve.length, 2);
});

test("overlapping trades use equity from before their entry", () => {
  const j = journey([
    { id: "a", resultR: 1, filledAt: "2026-12-03T01:00:00Z", closedAt: "2026-12-03T05:00:00Z" },
    { id: "b", resultR: 1, filledAt: "2026-12-03T02:00:00Z", closedAt: "2026-12-03T03:00:00Z" },
  ], 10_000, 1);
  assert.equal(j.byId.get("b"), 100);
  assert.equal(j.byId.get("a"), 100); // entered before b closed
  assert.equal(j.equity, 10_200);
});

test("open and junk rows are ignored; defaults are the public journey", () => {
  const j = journey([{ id: "x", resultR: null, filledAt: null, closedAt: null }]);
  assert.equal(j.start, JOURNEY.start);
  assert.equal(j.pnl, 0);
  assert.equal(j.pct, 0);
});
