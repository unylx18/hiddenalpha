import test from "node:test";
import assert from "node:assert/strict";
import { signalProgress } from "../lib/trading/v2/signal-feed.ts";

const short = { side: "SHORT", status: "OPEN", entry: 100, stop: 101, takeProfit: 98, exitLevel: null };

test("short halfway to target", () => {
  const p = signalProgress(short, 99);
  assert.equal(p.kind, "target"); assert.equal(p.toward, "target"); assert.equal(p.frac, 0.5);
  assert.equal(p.movePct, 1);
});
test("short moving to stop", () => {
  const p = signalProgress(short, 100.5);
  assert.equal(p.toward, "stop"); assert.equal(p.frac, 0.5);
});
test("pending shows distance to entry", () => {
  const p = signalProgress({ ...short, status: "PENDING" }, 101);
  assert.equal(p.kind, "pending"); assert.equal(Math.round(p.distPct * 100) / 100, 1);
});
test("trailing long locks profit once the stop is above entry", () => {
  const p = signalProgress({ side: "LONG", status: "OPEN", entry: 100, stop: 90, takeProfit: null, exitLevel: 104 }, 110);
  assert.equal(p.kind, "trail"); assert.equal(p.movePct, 10); assert.equal(p.lockedPct, 4);
});
test("closed or bad price gives nothing", () => {
  assert.equal(signalProgress({ ...short, status: "WIN" }, 99), null);
  assert.equal(signalProgress(short, 0), null);
});
