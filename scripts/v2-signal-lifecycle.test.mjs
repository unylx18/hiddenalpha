import assert from "node:assert/strict";
import test from "node:test";
import { resolveSignal, suggestedLeverage } from "../lib/trading/v2/signal-lifecycle.ts";

const M = 60_000;
const opts = { candleMs: 5 * M, barMs: 60 * M, entryWindowBars: 3, maxHoldBars: 48 };
const T0 = Date.UTC(2026, 11, 2, 0, 0);
const long = { side: "LONG", entry: 100, stop: 98, takeProfit: 103, signalAt: T0 };
const short = { side: "SHORT", entry: 100, stop: 102, takeProfit: 97, signalAt: T0 };
const c = (i, low, high, close = (low + high) / 2) => ({ openTime: T0 + i * 5 * M, low, high, close });
const late = T0 + 24 * 60 * M;

test("pending until price trades through entry", () => {
  const r = resolveSignal(long, [c(0, 100.5, 101)], T0 + 10 * M, opts);
  assert.equal(r.status, "PENDING");
});

test("fills, then wins when target is reached first", () => {
  const r = resolveSignal(long, [c(0, 99.5, 100.5), c(1, 100, 102), c(2, 101, 103.2)], late, opts);
  assert.equal(r.status, "WIN");
  assert.equal(r.filledAt, T0);
  assert.equal(r.closedAt, T0 + 10 * M);
  assert.equal(r.resultR, 1.5);
  assert.equal(r.resultPct, 3);
});

test("short loses when stop is hit", () => {
  const r = resolveSignal(short, [c(0, 99.8, 100.2), c(1, 100, 102.5)], late, opts);
  assert.equal(r.status, "LOSS");
  assert.equal(r.resultR, -1);
  assert.equal(r.ambiguous, false);
});

test("stop and target in the same candle count as a flagged loss", () => {
  const r = resolveSignal(long, [c(0, 99.9, 100.1), c(1, 97.5, 103.5)], late, opts);
  assert.equal(r.status, "LOSS");
  assert.equal(r.ambiguous, true);
});

test("target inside the fill candle is not counted; stop inside it is", () => {
  assert.equal(resolveSignal(long, [c(0, 99.5, 103.5)], T0 + 6 * M, opts).status, "OPEN");
  assert.equal(resolveSignal(long, [c(0, 97, 101)], T0 + 6 * M, opts).status, "LOSS");
});

test("unfilled signal expires after the entry window", () => {
  const r = resolveSignal(long, [c(0, 101, 102), c(1, 101, 102)], T0 + 4 * 60 * M, opts);
  assert.equal(r.status, "EXPIRED");
});

test("ignores the unfinished candle and candles before the signal", () => {
  const r = resolveSignal(long, [{ openTime: T0 - 5 * M, low: 90, high: 110, close: 100 }, c(0, 99, 101)], T0 + 2 * M, opts);
  assert.equal(r.status, "PENDING");
});

test("open trade times out at market after max hold", () => {
  const candles = [c(0, 99.9, 100.1)];
  for (let i = 1; i <= 48 * 12 + 1; i++) candles.push(c(i, 99, 101, 100.5));
  const r = resolveSignal(long, candles, late * 4, opts);
  assert.equal(r.status, "TIMEOUT");
  assert.equal(r.exitPrice, 100.5);
});

test("suggested leverage keeps a stop-out near 10% of margin", () => {
  assert.equal(suggestedLeverage(100, 99), 10);
  assert.equal(suggestedLeverage(100, 99.2), 12);
  assert.equal(suggestedLeverage(100, 90), 1);
  assert.equal(suggestedLeverage(100, 99.9), 20);
});
