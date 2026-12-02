import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_DISCIPLINE_RULES, decodeDisciplineRules, evaluateDiscipline,
  tradesClosedToday, trailingLossStreak, validateRuleValue,
} from "../lib/trading/v2/discipline-rules.ts";

const WITA = 480; // UTC+8
// 2026-12-02 10:00 WITA
const now = new Date("2026-12-02T02:00:00Z");

let n = 0;
function trade(closedAt, pnl, fees = 0) {
  // LONG 1 unit: net = exit - entry - fees
  return { id: "t" + (++n), symbol: "BTCUSDT", direction: "LONG", quantity: 1,
    entry: 100, exit: 100 + pnl + fees, feesUsd: fees,
    openedAt: closedAt, closedAt, riskUsd: null, notes: "" };
}
const base = {
  rules: DEFAULT_DISCIPLINE_RULES, equityUsd: 1000, plannedRiskPercent: 1,
  plannedLossUsd: 10, netRiskReward: 2, trades: [], now, utcOffsetMinutes: WITA,
};
const status = (r, id) => r.checks.find(c => c.id === id).status;

test("clean slate with a good plan is CLEAR", () => {
  const r = evaluateDiscipline(base);
  assert.equal(r.verdict, "CLEAR");
  assert.equal(r.today.trades, 0);
  assert.equal(r.today.remainingLossUsd, 30);
});

test("risk above personal limit blocks", () => {
  const r = evaluateDiscipline({ ...base, plannedRiskPercent: 2 });
  assert.equal(status(r, "maxRiskPercent"), "block");
  assert.equal(r.verdict, "STOP");
});

test("R:R below minimum blocks; missing target warns", () => {
  assert.equal(status(evaluateDiscipline({ ...base, netRiskReward: 1.2 }), "minNetRiskReward"), "block");
  const r = evaluateDiscipline({ ...base, netRiskReward: null });
  assert.equal(status(r, "minNetRiskReward"), "warn");
  assert.equal(r.verdict, "CAUTION");
});

test("local day boundary uses the trader's offset, not UTC", () => {
  // 2026-12-01 17:30 UTC = 2026-12-02 01:30 WITA -> today
  // 2026-12-01 15:30 UTC = 2026-12-01 23:30 WITA -> yesterday
  const trades = [trade("2026-12-01T17:30:00Z", 5), trade("2026-12-01T15:30:00Z", 5)];
  assert.equal(tradesClosedToday(trades, now, WITA).length, 1);
  assert.equal(tradesClosedToday(trades, now, 0).length, 0);
});

test("trade count: last allowed trade warns, beyond limit blocks", () => {
  const two = [trade("2026-12-02T00:10:00Z", 5), trade("2026-12-02T00:40:00Z", 5)];
  assert.equal(status(evaluateDiscipline({ ...base, trades: two }), "maxTradesPerDay"), "warn");
  const three = [...two, trade("2026-12-02T01:10:00Z", 5)];
  assert.equal(status(evaluateDiscipline({ ...base, trades: three }), "maxTradesPerDay"), "block");
});

test("loss streak counts trailing losses only, a win resets it", () => {
  const seq = [trade("2026-12-02T00:00:00Z", -5), trade("2026-12-02T00:10:00Z", 4),
    trade("2026-12-02T00:20:00Z", -3), trade("2026-12-02T00:30:00Z", -2)];
  assert.equal(trailingLossStreak(seq), 2);
  const r = evaluateDiscipline({ ...base, rules: { ...DEFAULT_DISCIPLINE_RULES, maxTradesPerDay: 0 }, trades: seq });
  assert.equal(status(r, "maxConsecutiveLosses"), "block");
  assert.equal(trailingLossStreak([trade("2026-12-02T00:00:00Z", 0)]), 0, "breakeven is not a loss");
});

test("fees turn a small gross win into a net loss", () => {
  // gross +1, fees 2 -> net -1
  const t = trade("2026-12-02T00:00:00Z", -1, 2);
  assert.equal(trailingLossStreak([t]), 1);
});

test("daily loss: blocks at limit, warns when stop-out would breach it", () => {
  const down25 = [trade("2026-12-02T00:00:00Z", -25)];
  const r1 = evaluateDiscipline({ ...base, rules: { ...DEFAULT_DISCIPLINE_RULES, maxConsecutiveLosses: 0 }, trades: down25 });
  assert.equal(status(r1, "maxDailyLossPercent"), "warn"); // 5 left, stop-out 10
  assert.equal(r1.today.remainingLossUsd, 5);
  const down30 = [trade("2026-12-02T00:00:00Z", -30)];
  const r2 = evaluateDiscipline({ ...base, rules: { ...DEFAULT_DISCIPLINE_RULES, maxConsecutiveLosses: 0 }, trades: down30 });
  assert.equal(status(r2, "maxDailyLossPercent"), "block");
});

test("disabled rules report off and never block", () => {
  const off = { ...DEFAULT_DISCIPLINE_RULES, minNetRiskReward: 0, maxTradesPerDay: 0, maxConsecutiveLosses: 0, maxDailyLossPercent: 0 };
  const r = evaluateDiscipline({ ...base, rules: off, netRiskReward: null,
    trades: [trade("2026-12-02T00:00:00Z", -500)] });
  assert.equal(r.verdict, "CLEAR");
  assert.equal(r.today.remainingLossUsd, null);
});

test("stored rules decode with per-field fallback to defaults", () => {
  assert.deepEqual(decodeDisciplineRules(null), DEFAULT_DISCIPLINE_RULES);
  assert.deepEqual(decodeDisciplineRules("not json"), DEFAULT_DISCIPLINE_RULES);
  const r = decodeDisciplineRules(JSON.stringify({ maxRiskPercent: 0.5, maxTradesPerDay: 2.5, maxDailyLossPercent: 999 }));
  assert.equal(r.maxRiskPercent, 0.5);
  assert.equal(r.maxTradesPerDay, DEFAULT_DISCIPLINE_RULES.maxTradesPerDay);
  assert.equal(r.maxDailyLossPercent, DEFAULT_DISCIPLINE_RULES.maxDailyLossPercent);
});

test("rule validation rejects out-of-range values", () => {
  assert.throws(() => validateRuleValue("maxRiskPercent", 6));
  assert.throws(() => validateRuleValue("maxTradesPerDay", 1.5));
  assert.equal(validateRuleValue("minNetRiskReward", 0), 0);
  assert.throws(() => evaluateDiscipline({ ...base, equityUsd: 0 }));
});
