import assert from "node:assert/strict";
import test from "node:test";
import { entryBalance, openPnl, sumLocked } from "../lib/trading/v2/open-pnl.ts";

const account = { start: 30000, curve: [{ at: "2026-12-10T00:00:00Z", equity: 40000, id: "a" }, { at: "2026-12-20T00:00:00Z", equity: 42000, id: "b" }] };
const row = { status: "OPEN", side: "LONG", entry: 100, stop: 96, signalAt: "2026-12-15T00:00:00Z", filledAt: null };

test("a running signal risks 1% of the balance at entry", () => {
  assert.equal(entryBalance(row, account), 40000);
  assert.equal(openPnl(row, 104, 40000).total, 400);
  assert.equal(openPnl({ ...row, side: "SHORT", stop: 104 }, 104, 40000).total, -400);
  assert.equal(openPnl(row, undefined, 40000), null);
  assert.equal(openPnl({ ...row, status: "PENDING" }, 104, 40000), null);
});

test("locked totals skip readable signals, stay per market and never guess a missing price", () => {
  const rows = [{ id: "1", gold: false, pnl: 403 }, { id: "2", gold: false, pnl: -121 }, { id: "3", gold: true, pnl: null }];
  assert.deepEqual(sumLocked(rows, new Set()), { crypto: { count: 2, pnl: 280 }, gold: { count: 1, pnl: null } });
  assert.deepEqual(sumLocked(rows, new Set(["1"])).crypto, { count: 1, pnl: -120 });
  assert.deepEqual(sumLocked([], new Set()).crypto, { count: 0, pnl: 0 });
});
