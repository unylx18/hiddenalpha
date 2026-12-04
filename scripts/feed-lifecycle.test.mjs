import assert from "node:assert/strict";
import test from "node:test";
import { canNotifyNew, lifecycleStats } from "../lib/trading/v2/feed-lifecycle.ts";

test("all lifecycle states count, but cancellations are not executed trades or losses", () => {
  const stats = lifecycleStats([
    { status: "PENDING" }, { status: "OPEN" }, { status: "EXPIRED" },
    { status: "WIN", resultR: 1.5 }, { status: "LOSS", resultR: -1 },
    { status: "TIMEOUT", resultR: 0 },
  ]);
  assert.deepEqual(stats, { total: 6, pending: 1, active: 1, cancelled: 1, executed: 4,
    closed: 3, wins: 1, executionRate: 66.7, cancellationRate: 16.7, winRate: 33.3 });
});

test("empty feed has no denominator", () => {
  const s = lifecycleStats([]);
  assert.equal(s.total, 0);
  assert.equal(s.executionRate, null);
  assert.equal(s.cancellationRate, null);
  assert.equal(s.winRate, null);
});

test("new alerts exclude expired or finished signals and past validity deadlines", () => {
  const now = Date.parse("2026-12-04T04:00:00Z");
  assert.equal(canNotifyNew({ status: "PENDING", validUntil: "2026-12-04T04:01:00Z" }, now), true);
  assert.equal(canNotifyNew({ status: "PENDING", validUntil: "2026-12-04T04:00:00Z" }, now), false);
  assert.equal(canNotifyNew({ status: "PENDING", validUntil: null }, now), true);
  assert.equal(canNotifyNew({ status: "OPEN", validUntil: "2026-12-04T03:59:00Z" }, now), true);
  for (const status of ["EXPIRED", "WIN", "LOSS", "TIMEOUT"]) assert.equal(canNotifyNew({ status }, now), false);
});
