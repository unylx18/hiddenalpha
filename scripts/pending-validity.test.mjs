import assert from "node:assert/strict";
import test from "node:test";
import {
  PENDING_VALIDITY, cancelReasonLabel, clockExpired, pendingDeadline, pendingValidityText, stepPending,
} from "../lib/trading/v2/pending-validity.ts";

const M = 60_000;
const long = { side: "LONG", entry: 100, stop: 92, signalAt: 0, engine: "swing-4h" };
const bar = (time, low, high, durationMs = M) => ({ time, low, high, durationMs });

test("constants: half an R, four 15m candles, three 4h candles, no trend cap", () => {
  assert.equal(PENDING_VALIDITY.missedMoveR, 0.5);
  assert.equal(PENDING_VALIDITY.timeCapCandles["intraday-15m"], 4);
  assert.equal(PENDING_VALIDITY.timeCapCandles["swing-4h"], 3);
  assert.equal(pendingDeadline(0, "trend-d1"), null);
  assert.equal(pendingDeadline(0, "intraday-15m"), 4 * 15 * M);
  assert.equal(pendingDeadline(0, "swing-4h"), 3 * 4 * 60 * M);
});

test("a long that runs 0.5R without trading the entry is MISSED", () => {
  const step = stepPending(long, bar(0, 101, 104));
  assert.deepEqual(step, { action: "cancel", reason: "MISSED", at: M });
});

test("less than 0.5R and still above entry stays pending", () => {
  assert.deepEqual(stepPending(long, bar(0, 101, 103)), { action: "pending" });
});

test("touching the entry is not a cancel, even if the stop is also in the candle", () => {
  assert.equal(stepPending(long, bar(0, 99, 101)).action, "pending");
  assert.equal(stepPending(long, bar(0, 90, 101)).action, "pending");
});

test("stop prints before the entry is SL_BEFORE_ENTRY", () => {
  const step = stepPending(long, bar(0, 91, 99));
  assert.equal(step.reason, "SL_BEFORE_ENTRY");
});

test("a short mirrors the missed move and the stop", () => {
  const short = { side: "SHORT", entry: 100, stop: 108, signalAt: 0, engine: "intraday-15m" };
  assert.equal(stepPending(short, bar(0, 96, 99)).reason, "MISSED");
  assert.equal(stepPending(short, bar(0, 101, 109)).reason, "SL_BEFORE_ENTRY");
  assert.equal(stepPending(short, bar(0, 99, 101)).action, "pending");
});

test("the time cap cancels only after the last candle, and only if entry was not touched", () => {
  const early = stepPending(
    { ...long, engine: "intraday-15m" },
    bar(0, 101, 102, 15 * M),
  );
  assert.equal(early.action, "pending");
  const last = stepPending(
    { ...long, engine: "intraday-15m" },
    bar(3 * 15 * M, 101, 102, 15 * M),
  );
  assert.equal(last.reason, "EXPIRED");
  assert.equal(clockExpired(0, "swing-4h", 3 * 4 * 60 * M).reason, "EXPIRED");
  assert.equal(clockExpired(0, "trend-d1", 10 * 24 * 60 * M).action, "pending");
});

test("the pending card names both prices and the WIB deadline", () => {
  const text = pendingValidityText({
    side: "LONG", entry: 100, stop: 92, validUntil: "2026-12-04T04:00:00.000Z",
  });
  assert.equal(text, "Batal jika harga < 92.00 atau > 104.00, atau lewat 11.00 WIB");
  assert.equal(cancelReasonLabel("MISSED"), "Harga lari tanpa menyentuh entry");
  assert.equal(cancelReasonLabel("SL_BEFORE_ENTRY"), "Stop kena sebelum entry");
  assert.equal(cancelReasonLabel(null), "Tidak tereksekusi");
});
