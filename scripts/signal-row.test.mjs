import assert from "node:assert/strict";
import test from "node:test";
import { liveStop, markR, nextCandleLabel, stopPhaseLabel } from "../lib/trading/v2/signal-row.ts";

test("phase labels are the three the row prints", () => {
  assert.equal(stopPhaseLabel("initial"), "SL awal");
  assert.equal(stopPhaseLabel(null), "SL awal");
  assert.equal(stopPhaseLabel("breakeven"), "Breakeven");
  assert.equal(stopPhaseLabel("trailing"), "Trailing profit");
});

test("the live stop is current_stop, not the published stop", () => {
  assert.equal(liveStop({ stop: 90, currentStop: 101, engine: "swing-4h" }), 101);
  assert.equal(liveStop({ stop: 90, currentStop: null, exitLevel: 95, engine: "swing-4h" }), 95);
  assert.equal(liveStop({ stop: 90, currentStop: null, exitLevel: 80, engine: "trend-d1" }), 90);
});

test("mark R uses the initial risk and blends a partial", () => {
  const s = { side: "LONG", entry: 100, stop: 90 };
  assert.ok(Math.abs(markR(s, 110) - 1) < 1e-9);
  assert.ok(Math.abs(markR({ ...s, partialPrice: 115, partialFraction: 0.5 }, 110) - (0.5 * 1.5 + 0.5 * 1)) < 1e-9);
});

test("the hero names the next candle instead of a free-running countdown", () => {
  const at = Date.UTC(2026, 11, 4, 1, 10);
  assert.match(nextCandleLabel("swing-4h", at), /^Live · candle 4 jam berikutnya \d{2}:\d{2} WIB$/);
  assert.match(nextCandleLabel("intraday-15m", at), /15 menit/);
});
