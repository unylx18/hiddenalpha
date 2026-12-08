import assert from "node:assert/strict";
import test from "node:test";
import { REPUBLISH_COOLDOWN, cooldownMs, republishBlocked } from "../lib/trading/v2/republish-cooldown.ts";

const M = 60_000;
const stamp = (over = {}) => ({
  symbol: "LINKUSDT", side: "LONG", engine: "intraday-15m", reason: "MISSED", closedAt: 0, ...over,
});

test("cooldown is one validity window: 4×15m and 3×4h", () => {
  assert.deepEqual(REPUBLISH_COOLDOWN.reasons, ["MISSED", "EXPIRED"]);
  assert.equal(REPUBLISH_COOLDOWN.candles["intraday-15m"], 4);
  assert.equal(REPUBLISH_COOLDOWN.candles["swing-4h"], 3);
  assert.equal(cooldownMs("intraday-15m"), 4 * 15 * M);
  assert.equal(cooldownMs("swing-4h"), 3 * 4 * 60 * M);
  assert.equal(cooldownMs("trend-d1"), null);
});

test("a MISSED cancel blocks the same symbol, side and engine inside the window", () => {
  const recent = [stamp()];
  const candidate = { symbol: "LINKUSDT", side: "LONG", engine: "intraday-15m" };
  assert.equal(republishBlocked(recent, candidate, 4 * 15 * M - 1), true);
  assert.equal(republishBlocked(recent, candidate, 4 * 15 * M), false);
});

test("EXPIRED blocks the same way, including swing's longer window", () => {
  const recent = [stamp({ engine: "swing-4h", reason: "EXPIRED", symbol: "ADAUSDT", side: "SHORT" })];
  const candidate = { symbol: "ADAUSDT", side: "SHORT", engine: "swing-4h" };
  assert.equal(republishBlocked(recent, candidate, 3 * 4 * 60 * M - 1), true);
  assert.equal(republishBlocked(recent, candidate, 3 * 4 * 60 * M), false);
});

test("SL_BEFORE_ENTRY, the other side, another symbol and another engine do not block", () => {
  const recent = [
    stamp({ reason: "SL_BEFORE_ENTRY" }),
    stamp({ side: "SHORT", reason: "MISSED" }),
    stamp({ symbol: "ADAUSDT", reason: "EXPIRED" }),
    stamp({ engine: "swing-4h", reason: "MISSED" }),
  ];
  assert.equal(republishBlocked(recent, { symbol: "LINKUSDT", side: "LONG", engine: "intraday-15m" }, M), false);
});

test("trend has no republish cooldown", () => {
  const recent = [stamp({ engine: "trend-d1", reason: "MISSED" })];
  assert.equal(republishBlocked(recent, { symbol: "LINKUSDT", side: "LONG", engine: "trend-d1" }, M), false);
});
