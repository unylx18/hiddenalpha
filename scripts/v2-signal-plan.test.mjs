import assert from "node:assert/strict";
import test from "node:test";
import { buildSignalPlan } from "../lib/trading/v2/signal-plan.ts";

const levels = { r1: 103, r2: 106, s1: 98, s2: 95 };
const base = { bias: "BULLISH", confidence: 70, close: 100, atr: 2, levels };

test("bullish plan uses structure stop below S1 with ATR buffer", () => {
  const p = buildSignalPlan(base);
  assert.equal(p.status, "SIGNAL");
  assert.equal(p.side, "LONG");
  assert.equal(p.stop, 97.5); // 98 - 0.25*2
  assert.equal(p.riskPerUnit, 2.5);
  assert.equal(p.tp1, 103.75);
  assert.equal(p.tp2, 107.5);
  assert.equal(p.stopSource, "structure");
  assert.match(p.warnings[0], /Resistance 103/);
});

test("bearish plan mirrors around R1", () => {
  const p = buildSignalPlan({ ...base, bias: "BEARISH" });
  assert.equal(p.side, "SHORT");
  assert.equal(p.stop, 103.5);
  assert.ok(p.tp1 < 100 && p.tp2 < p.tp1);
});

test("neutral, low confidence and missing ATR are NO_TRADE", () => {
  assert.equal(buildSignalPlan({ ...base, bias: "NEUTRAL" }).status, "NO_TRADE");
  assert.equal(buildSignalPlan({ ...base, confidence: 40 }).status, "NO_TRADE");
  assert.equal(buildSignalPlan({ ...base, atr: null }).status, "NO_TRADE");
});

test("stop too tight is widened to the ATR minimum", () => {
  const p = buildSignalPlan({ ...base, levels: { ...levels, s1: 99.9 } });
  assert.equal(p.stopSource, "atr");
  assert.equal(p.riskPerUnit, 1.5);
});

test("structure too far away rejects the trade", () => {
  const p = buildSignalPlan({ ...base, levels: { ...levels, s1: 90 } });
  assert.equal(p.status, "NO_TRADE");
});

test("missing or wrong-side structure falls back to ATR stop", () => {
  const p = buildSignalPlan({ ...base, levels: { r1: null, r2: null, s1: 101, s2: null } });
  assert.equal(p.stopSource, "atr");
  assert.equal(p.stop, 98.5);
});
