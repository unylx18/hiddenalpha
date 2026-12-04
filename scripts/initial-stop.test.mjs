import assert from "node:assert/strict";
import test from "node:test";
import { INITIAL_STOP, initialStop, sizeMultiple } from "../lib/trading/v2/initial-stop.ts";

const bars = (lows, highs) => lows.map((low, i) => ({ low, high: highs[i] }));

test("a wide ATR is capped so swing size is at least 0.4x equity at 1% risk", () => {
  // 3x an ATR of 2.5 on a 100 entry used to be a 7.5% stop (~0.13x). Cap is 2.5%.
  const s = initialStop({
    side: "LONG", entry: 100, atr: 2.5,
    priorBars: bars([90, 91, 92], [101, 102, 103]),
    profile: INITIAL_STOP["swing-4h"],
  });
  assert.equal(s.bound, "cap");
  assert.ok(Math.abs(s.distance - 2.5) < 1e-9);
  assert.equal(s.stop, 97.5);
  assert.ok(sizeMultiple(100, s.stop) >= 0.4 - 1e-9);
});

test("structure is used when it is tighter than ATR and inside the band", () => {
  const s = initialStop({
    side: "LONG", entry: 100, atr: 2,
    priorBars: bars([98.5], [101]),
    profile: INITIAL_STOP["swing-4h"],
  });
  assert.equal(s.basis, "structure");
  assert.equal(s.bound, "raw");
  assert.ok(Math.abs(s.distance - 1.5) < 1e-9);
  assert.equal(s.stop, 98.5);
});

test("a tiny structure stop is widened to the floor", () => {
  const s = initialStop({
    side: "SHORT", entry: 100, atr: 0.1,
    priorBars: bars([99], [100.2]),
    profile: INITIAL_STOP["swing-4h"],
  });
  assert.equal(s.bound, "floor");
  assert.ok(Math.abs(s.distance - 0.8) < 1e-9);
  assert.ok(Math.abs(s.stop - 100.8) < 1e-9);
});

test("intraday cap is 1.2 percent", () => {
  const s = initialStop({
    side: "SHORT", entry: 50, atr: 2,
    priorBars: [],
    profile: INITIAL_STOP["intraday-15m"],
  });
  assert.equal(s.bound, "cap");
  assert.ok(Math.abs(s.distance - 50 * 0.012) < 1e-9);
  assert.ok(s.stop > 50);
});
