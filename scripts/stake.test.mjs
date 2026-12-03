import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_STAKE, compactCapital, formatUsd, parseStake, pnlUsd } from "../lib/trading/v2/stake.ts";

test("pnl in dollars follows capital x risk", () => {
  assert.equal(pnlUsd(1.9, { capital: 10_000, riskPct: 1 }), 190);
  assert.equal(pnlUsd(-0.8, { capital: 5_000, riskPct: 2 }), -80);
  assert.equal(pnlUsd(null, DEFAULT_STAKE), 0);
});

test("stake parsing rejects junk and keeps sane values", () => {
  assert.deepEqual(parseStake(null), DEFAULT_STAKE);
  assert.deepEqual(parseStake("{bad"), DEFAULT_STAKE);
  assert.deepEqual(parseStake(JSON.stringify({ capital: 2500, riskPct: 2 })), { capital: 2500, riskPct: 2 });
  assert.deepEqual(parseStake(JSON.stringify({ capital: -5, riskPct: 7 })), DEFAULT_STAKE);
});

test("dollar formatting", () => {
  assert.equal(formatUsd(1010), "+$1,010");
  assert.equal(formatUsd(-180), "-$180");
  assert.equal(formatUsd(12.5), "+$12.50");
  assert.equal(formatUsd(0), "$0");
  assert.equal(formatUsd(250, { sign: false }), "$250");
  assert.equal(compactCapital(10_000), "$10rb");
});
