import assert from "node:assert/strict";
import test from "node:test";
import {
  EXIT_PROFILES, blendedR, breakevenStop, priceAtR, statusForClose, stepExit,
} from "../lib/trading/v2/exit-policy.ts";

const H4 = 4 * 3_600_000;
const swing = EXIT_PROFILES["swing-4h"];
const intra = EXIT_PROFILES["intraday-15m"];
const trend = EXIT_PROFILES["trend-d1"];

const long = (over = {}) => ({
  side: "LONG", entry: 100, initialStop: 92, stop: 92, phase: "initial",
  extreme: 100, partialPrice: null, reached1R: false, filledAt: 0, ...over,
});
const bar = (time, low, high, close = (low + high) / 2, open = close) =>
  ({ time, open, high, low, close, durationMs: H4 });

test("constants match the requested swing exit", () => {
  assert.equal(swing.feePct, 0.0015);
  assert.equal(swing.breakevenAtR, 1);
  assert.equal(swing.partialAtR, 1.5);
  assert.equal(swing.partialFraction, 0.5);
  assert.equal(swing.trailAtrMultiple, 2);
  assert.equal(swing.timeStopBars, 15);
  assert.equal(swing.timeStopBars * swing.barMs, 60 * 3_600_000);
  assert.equal(trend.partialAtR, null);
  assert.equal(trend.trailAtrMultiple, null);
  assert.equal(intra.maxHoldBars, 36);
});

test("a long that has not reached +1R keeps the initial stop", () => {
  const step = stepExit(long(), bar(0, 99, 105), 2, swing);
  assert.equal(step.close, null);
  assert.equal(step.state.stop, 92);
  assert.equal(step.state.phase, "initial");
  assert.equal(step.state.reached1R, false);
});

test("reaching +1R moves the stop to entry plus fees, and only for the next bar", () => {
  const step = stepExit(long(), bar(0, 99, 108), 2, swing);
  assert.equal(step.close, null);
  assert.equal(step.state.reached1R, true);
  assert.equal(step.state.phase, "breakeven");
  assert.ok(Math.abs(step.state.stop - breakevenStop(100, "LONG", 0.0015)) < 1e-9);
  const stopped = stepExit(step.state, bar(H4, 100, 101, 100.5, 101), 2, swing);
  assert.equal(stopped.close.reason, "breakeven");
  assert.equal(stopped.close.price, step.state.stop);
  assert.equal(statusForClose(stopped.close.reason, blendedR(stopped.state, stopped.close.price, 0.5)), "WIN");
});

test("the same bar cannot both stop out and arm breakeven", () => {
  const step = stepExit(long(), bar(0, 90, 110), 2, swing);
  assert.equal(step.close.reason, "stop");
  assert.equal(step.close.price, 92);
  assert.equal(step.state.phase, "initial");
});

test("partial at +1.5R then a 2 ATR trail that only ratchets up", () => {
  let state = stepExit(long(), bar(0, 99, 112), 2, swing).state;
  assert.equal(state.partialPrice, 112);
  assert.equal(state.phase, "trailing");
  assert.equal(state.stop, 112 - 4);
  state = stepExit(state, bar(H4, 110, 120), 2, swing).state;
  assert.equal(state.stop, 120 - 4);
  const back = stepExit(state, bar(2 * H4, 117, 118), 2, swing);
  assert.equal(back.state.stop, 116);
  assert.equal(back.close, null);
});

test("the trail does not start before the partial", () => {
  const step = stepExit(long(), bar(0, 99, 110), 2, swing);
  assert.equal(step.state.partialPrice, null);
  assert.equal(step.state.phase, "breakeven");
  assert.ok(Math.abs(step.state.stop - 100.15) < 1e-9);
});

test("a short mirrors breakeven", () => {
  const state = {
    side: "SHORT", entry: 100, initialStop: 108, stop: 108, phase: "initial",
    extreme: 100, partialPrice: null, reached1R: false, filledAt: 0,
  };
  const step = stepExit(state, bar(0, 92, 101), 2, swing);
  assert.equal(step.close, null);
  assert.equal(step.state.phase, "breakeven");
  assert.ok(Math.abs(step.state.stop - priceAtR(100, 108, "SHORT", 0)) < 1);
  assert.ok(step.state.stop < 100);
  assert.ok(Math.abs(step.state.stop - 99.85) < 1e-9);
});

test("time stop closes a trade that never reached +1R, and not one that did", () => {
  const deadline = 14 * H4;
  const stuck = stepExit(long(), bar(deadline, 93, 107, 95), 2, swing);
  assert.equal(stuck.close.reason, "time");
  assert.equal(stuck.close.price, 95);
  assert.equal(statusForClose("time", -0.5), "TIMEOUT");
  const alive = stepExit(long({ reached1R: true, stop: 100.15, phase: "breakeven" }), bar(deadline, 101, 109, 104), 2, swing);
  assert.equal(alive.close, null);
});

test("a gap through the stop fills at the open", () => {
  const armed = long({ stop: 100.15, phase: "breakeven", reached1R: true });
  const step = stepExit(armed, bar(H4, 99, 100, 99.5, 100), 2, swing);
  assert.equal(step.close.price, 100);
  assert.equal(step.close.reason, "breakeven");
});

test("hitting the fixed target books the partial and closes the rest there", () => {
  const target = priceAtR(100, 92, "LONG", 2);
  const step = stepExit(long(), bar(0, 99, target), 2, intra, target);
  assert.equal(step.close.reason, "target");
  assert.equal(step.close.price, target);
  assert.equal(step.state.partialPrice, priceAtR(100, 92, "LONG", 1.5));
  const r = blendedR(step.state, target, intra.partialFraction);
  assert.ok(Math.abs(r - (0.5 * 1.5 + 0.5 * 2)) < 1e-9);
});

test("trend profile only moves to breakeven", () => {
  const step = stepExit(long(), bar(0, 99, 130), 2, trend);
  assert.equal(step.close, null);
  assert.equal(step.state.partialPrice, null);
  assert.equal(step.state.phase, "breakeven");
  assert.ok(Math.abs(step.state.stop - 100.15) < 1e-9);
});
