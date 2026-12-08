import assert from "node:assert/strict";
import test from "node:test";
import { INITIAL_STOP, initialStop } from "../lib/trading/v2/initial-stop.ts";
import { INTRADAY_ENTRY, intradayVwapEntry, missRoomR, placeIntradayLimit } from "../lib/trading/v2/intraday-entry.ts";
import { missedPrice, stepPending } from "../lib/trading/v2/pending-validity.ts";

const M = 60_000;
const flat = (n = 8) => Array.from({ length: n }, () => ({ high: 100.2, low: 99.7 }));

test("the shallow cap is a quarter R, inside the half-R miss", () => {
  assert.equal(INTRADAY_ENTRY.maxPullbackFromCloseR, 0.25);
  assert.ok(INTRADAY_ENTRY.maxPullbackFromCloseR < 0.5);
});

test("a close already next to VWAP keeps the VWAP limit", () => {
  const placed = placeIntradayLimit({
    side: "LONG", close: 100.05, vwap: 100, atr: 0.1, priorBars: flat(),
  });
  assert.equal(placed.placement, "vwap");
  assert.equal(placed.entry, 100);
  assert.ok(placed.stop < placed.entry);
  assert.ok(missRoomR("LONG", 100.05, placed.entry, placed.stop) >= 0.25 - 1e-9);
});

test("an extended long is a shallower limit and is not already MISSED", () => {
  const close = 105;
  const vwap = 100;
  const prior = Array.from({ length: 8 }, () => ({ high: 104, low: 99 }));
  const atVwap = initialStop({
    side: "LONG", entry: vwap, atr: 0.5, priorBars: prior, profile: INITIAL_STOP["intraday-15m"],
  });
  const oldMiss = missedPrice("LONG", vwap, atVwap.stop);
  assert.ok(oldMiss <= close, "the VWAP limit's 0.5R miss is already at or behind the close");

  const placed = placeIntradayLimit({ side: "LONG", close, vwap, atr: 0.5, priorBars: prior });
  assert.equal(placed.placement, "shallow");
  assert.ok(placed.entry > vwap);
  assert.ok(placed.entry < close);
  assert.ok(missRoomR("LONG", close, placed.entry, placed.stop) >= 0.25 - 1e-6);
  assert.ok(placed.tp > placed.entry);
  assert.ok(placed.stop < placed.entry);

  const pending = { side: "LONG", entry: placed.entry, stop: placed.stop, signalAt: 0, engine: "intraday-15m" };
  const held = stepPending(pending, { time: 0, low: placed.entry + 0.01, high: close, durationMs: M });
  assert.equal(held.action, "pending");
  const ran = stepPending(pending, {
    time: 0, low: placed.entry + 0.01, high: missedPrice("LONG", placed.entry, placed.stop), durationMs: M,
  });
  assert.equal(ran.reason, "MISSED");
});

test("an extended short mirrors the shallow limit", () => {
  const close = 95;
  const vwap = 100;
  const prior = Array.from({ length: 8 }, () => ({ high: 101, low: 96 }));
  const atVwap = initialStop({
    side: "SHORT", entry: vwap, atr: 0.5, priorBars: prior, profile: INITIAL_STOP["intraday-15m"],
  });
  assert.ok(missedPrice("SHORT", vwap, atVwap.stop) >= close);

  const placed = placeIntradayLimit({ side: "SHORT", close, vwap, atr: 0.5, priorBars: prior });
  assert.equal(placed.placement, "shallow");
  assert.ok(placed.entry < vwap);
  assert.ok(placed.entry > close);
  assert.ok(placed.stop > placed.entry);
  assert.ok(placed.tp < placed.entry);
  assert.ok(missRoomR("SHORT", close, placed.entry, placed.stop) >= 0.25 - 1e-6);

  const pending = { side: "SHORT", entry: placed.entry, stop: placed.stop, signalAt: 0, engine: "intraday-15m" };
  assert.equal(stepPending(pending, { time: 0, low: close, high: placed.entry - 0.01, durationMs: M }).action, "pending");
  assert.equal(stepPending(pending, {
    time: 0, low: missedPrice("SHORT", placed.entry, placed.stop), high: placed.entry - 0.01, durationMs: M,
  }).reason, "MISSED");
});

test("a short candle history is not a signal", () => {
  assert.equal(intradayVwapEntry([]), null);
  assert.equal(intradayVwapEntry(Array.from({ length: 30 }, (_, i) => ({
    t: i * 15 * M, o: 100, h: 101, l: 99, c: 100, v: 1,
  }))), null);
});

test("a rising VWAP pullback with an extended close publishes a shallow limit", () => {
  const M15 = 15 * M;
  const start = Date.UTC(2026, 0, 5);
  const n = 96 * 4;
  const candles = [];
  let px = 100;
  for (let i = 0; i < n; i++) {
    const o = px;
    const c = px + 0.03;
    candles.push({ t: start + i * M15, o, h: c + 0.04, l: o - 0.02, c, v: 1000 });
    px = c;
  }
  for (let j = n - 9; j <= n - 2; j++) {
    const b = candles[j];
    b.l = b.c - 0.55;
    b.h = b.c + 2.5;
  }
  const last = candles[n - 1];
  let signal = null;
  for (let i = 0; i < 80 && !signal; i++) {
    last.l -= 0.02;
    last.h = Math.max(last.h, last.o, last.c);
    signal = intradayVwapEntry(candles);
  }
  assert.ok(signal, "crafted uptrend should pass the VWAP pullback filter");
  assert.equal(signal.side, "LONG");
  assert.equal(signal.placement, "shallow");
  assert.ok(signal.entry > signal.vwap);
  assert.ok(signal.entry < signal.close);
  assert.ok(missRoomR(signal.side, signal.close, signal.entry, signal.stop) >= 0.25 - 1e-6);
  assert.ok(signal.reasons[1].includes("0,25R"));
  const prior = candles.slice(-9, -1).map(b => ({ high: b.h, low: b.l }));
  const mapped = initialStop({
    side: "LONG", entry: signal.entry, atr: signal.atr, priorBars: prior, profile: INITIAL_STOP["intraday-15m"],
  });
  const atrOnly = initialStop({
    side: "LONG", entry: signal.entry, atr: signal.atr, priorBars: [], profile: INITIAL_STOP["intraday-15m"],
  });
  assert.equal(signal.stop, mapped.stop);
  assert.equal(mapped.basis, "structure");
  assert.notEqual(signal.stop, atrOnly.stop);
  const old = initialStop({
    side: "LONG", entry: signal.vwap, atr: signal.atr, priorBars: prior, profile: INITIAL_STOP["intraday-15m"],
  });
  assert.ok(missedPrice("LONG", signal.vwap, old.stop) <= signal.close);
});
