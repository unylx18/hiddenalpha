import test from "node:test";
import assert from "node:assert/strict";
import { MIN_SIGNALS_FOR_STATS, summarize } from "../lib/track-record-stats.ts";

test("headline stats wait for a meaningful sample", () => {
  assert.ok(MIN_SIGNALS_FOR_STATS >= 30);
});

test("summary: win rate, net, average and drawdown (rows newest first)", () => {
  // Oldest -> newest: +2, -1, -1, -1, +2  => equity 2,1,0,-1,1 ; peak 2 ; max DD -3
  const rows = [2, -1, -1, -1, 2].reverse().map(result_r => ({ result_r }));
  const s = summarize(rows);
  assert.equal(s.closed, 5);
  assert.equal(s.wins, 2);
  assert.equal(s.winRate, 0.4);
  assert.equal(s.netR, 1);
  assert.equal(s.avgR, 0.2);
  assert.equal(s.maxDrawdown, -3);
});

test("summary of nothing is empty, not NaN", () => {
  const s = summarize([]);
  assert.equal(s.closed, 0);
  assert.equal(s.winRate, null);
  assert.equal(s.avgR, null);
  assert.equal(s.netR, 0);
  assert.equal(s.maxDrawdown, 0);
});
