import assert from "node:assert/strict";
import test from "node:test";
import { demoPlan, gainToRecover, losingStreak, REPLAY, REPLAY_FILL, replayCandles } from "../lib/welcome/demo-math.ts";
import { welcomeCopy } from "../lib/i18n/welcome-copy.ts";
import { leaves } from "../lib/i18n/leaves.ts";

test("ten losses in a row", () => {
  const one = losingStreak(1000, 1, 10), five = losingStreak(1000, 5, 10);
  assert.equal(one.length, 11);
  assert.equal(Math.round(one[10]), 904);
  assert.equal(Math.round(five[10]), 599);
  assert.equal(Math.round(gainToRecover(1000, five[10])), 67);
});

test("a wider stop shrinks the position and keeps the loss the same", () => {
  const near = demoPlan(1000, 1, 100, 98, 106), wide = demoPlan(1000, 1, 100, 95, 106);
  assert.equal(near.lossUsd, 10); assert.equal(wide.lossUsd, 10);
  assert.equal(Math.round(near.positionUsd), 500); assert.equal(Math.round(wide.positionUsd), 200);
  assert.equal(near.rr, 3);
});

test("each replay touches only the level it claims to, and only on the last candle", () => {
  for (const end of ["target", "stop"]) {
    const c = replayCandles(end), after = c.slice(REPLAY_FILL);
    assert.ok(c.slice(0, REPLAY_FILL).every(x => x.l > REPLAY.entry), "not filled early");
    assert.ok(after[0].l <= REPLAY.entry, "filled");
    assert.ok(after.slice(0, -1).every(x => x.l > REPLAY.stop && x.h < REPLAY.target));
    const last = after.at(-1);
    assert.equal(last.h >= REPLAY.target, end === "target");
    assert.equal(last.l <= REPLAY.stop, end === "stop");
  }
});

test("welcome copy has the same keys in both languages", () => {
  assert.deepEqual(leaves(welcomeCopy.en), leaves(welcomeCopy.id));
});
