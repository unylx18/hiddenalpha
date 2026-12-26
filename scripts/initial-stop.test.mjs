import assert from "node:assert/strict";
import test from "node:test";
import { INITIAL_STOP, initialStop, sizeMultiple } from "../lib/trading/v2/initial-stop.ts";

const bars = (lows, highs) => lows.map((low, i) => ({ low, high: highs[i] }));

const capped = { atrMultiple: 1.5, structureLookback: 6, minStopPct: 0.008, maxStopPct: 0.025 };

test("swing stop is 3x ATR, ignoring structure, without a cap", () => {
  for (const [side, stop] of [["LONG", 92.5], ["SHORT", 107.5]]) {
    const s = initialStop({
      side, entry: 100, atr: 2.5,
      priorBars: bars([98.5, 99], [101, 101.5]),
      profile: INITIAL_STOP["swing-4h"],
    });
    assert.equal(s.basis, "atr");
    assert.equal(s.bound, "raw");
    assert.ok(Math.abs(s.stop - stop) < 1e-9);
  }
  assert.ok(Math.abs(sizeMultiple(100, 92.5) - 1 / 7.5) < 1e-9);
});

test("a profile with a cap still tightens a wide ATR", () => {
  const s = initialStop({ side: "LONG", entry: 100, atr: 2.5, priorBars: bars([90, 91, 92], [101, 102, 103]), profile: capped });
  assert.equal(s.bound, "cap");
  assert.equal(s.stop, 97.5);
});

test("structure is used when it is tighter than ATR and inside the band", () => {
  const s = initialStop({ side: "LONG", entry: 100, atr: 2, priorBars: bars([98.5], [101]), profile: capped });
  assert.equal(s.basis, "structure");
  assert.equal(s.bound, "raw");
  assert.equal(s.stop, 98.5);
});

test("a tiny structure stop is widened to the floor", () => {
  const s = initialStop({
    side: "SHORT", entry: 100, atr: 0.1,
    priorBars: bars([99], [100.2]),
    profile: capped,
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
