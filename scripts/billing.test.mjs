import test from "node:test";
import assert from "node:assert/strict";
import { PLANS, REFERRAL_TRIAL_HOURS, VIP_CODE_DAYS, accessFromSubscription, formatAccessLeft, formatIdr, isPlanId, membershipFromSubscription, trialStage } from "../lib/billing/plans.ts";
import { buildExternalId, buildInvoiceBody, isPaidStatus, isValidCallbackToken, parseInvoice, xenditAuthHeader } from "../lib/billing/xendit.ts";

const NOW = Date.parse("2026-12-02T00:00:00Z");
const iso = (days) => new Date(NOW + days * 86_400_000).toISOString();

test("plans are whole-rupiah and yearly is cheaper per month", () => {
  assert.equal(VIP_CODE_DAYS, 3);
  assert.equal(REFERRAL_TRIAL_HOURS, 72);
  for (const p of Object.values(PLANS)) assert.ok(Number.isInteger(p.priceIdr) && p.priceIdr > 0);
  assert.ok(PLANS.yearly.priceIdr / 12 < PLANS.monthly.priceIdr);
  assert.ok(PLANS.vvip_yearly.priceIdr / 12 < PLANS.vvip_monthly.priceIdr);
  assert.equal(isPlanId("vvip_yearly"), true);
  assert.equal(isPlanId("monthly"), true);
  assert.equal(isPlanId("trial"), false);
  assert.equal(isPlanId(undefined), false);
  assert.match(formatIdr(149000), /^Rp149\.000$/);
});

test("access mirrors ha_has_access: trial, active, expired", () => {
  assert.deepEqual(accessFromSubscription(null, NOW), { hasAccess: false, tier: "none", endsAt: null, daysLeft: null });
  const trial = accessFromSubscription({ plan: "trial", status: "trialing", trial_ends_at: iso(3.5), current_period_end: null }, NOW);
  assert.equal(trial.hasAccess, true); assert.equal(trial.tier, "trial"); assert.equal(trial.daysLeft, 4);
  const ended = accessFromSubscription({ plan: "trial", status: "trialing", trial_ends_at: iso(-1), current_period_end: null }, NOW);
  assert.equal(ended.hasAccess, false); assert.equal(ended.tier, "none");
  const paid = accessFromSubscription({ plan: "yearly", status: "active", trial_ends_at: iso(-30), current_period_end: iso(200) }, NOW);
  assert.equal(paid.hasAccess, true); assert.equal(paid.tier, "yearly");
  const lapsed = accessFromSubscription({ plan: "monthly", status: "active", trial_ends_at: null, current_period_end: iso(-0.01) }, NOW);
  assert.equal(lapsed.hasAccess, false);
  const canceled = accessFromSubscription({ plan: "monthly", status: "canceled", trial_ends_at: null, current_period_end: iso(10) }, NOW);
  assert.equal(canceled.hasAccess, false);
});

test("external id is unique per time and does not leak the full user id", () => {
  const uid = "0d6f2c1e-9a7b-4c3d-8e2f-1a2b3c4d5e6f";
  const a = buildExternalId(uid, "monthly", NOW), b = buildExternalId(uid, "monthly", NOW + 1);
  assert.notEqual(a, b);
  assert.match(a, /^ha-monthly-0d6f2c1e9a7b-[0-9a-z]+$/);
  assert.ok(!a.includes(uid));
});

test("invoice body charges exactly the plan price in IDR and returns to /billing", () => {
  const body = buildInvoiceBody({ externalId: "ha-x", plan: PLANS.yearly, email: "a@b.co", origin: "https://app.test" });
  assert.equal(body.amount, PLANS.yearly.priceIdr);
  assert.equal(body.currency, "IDR");
  assert.equal(body.items[0].price, body.amount);
  assert.equal(body.success_redirect_url, "https://app.test/billing?status=success");
  assert.equal(xenditAuthHeader("sk"), "Basic " + Buffer.from("sk:").toString("base64"));
});

test("callback token check fails closed", () => {
  assert.equal(isValidCallbackToken("abc", "abc"), true);
  assert.equal(isValidCallbackToken("abd", "abc"), false);
  assert.equal(isValidCallbackToken("abc", undefined), false);
  assert.equal(isValidCallbackToken(undefined, "abc"), false);
  assert.equal(isValidCallbackToken("", ""), false);
  assert.equal(isValidCallbackToken("abcd", "abc"), false);
});

test("invoice parsing keeps only what the webhook needs", () => {
  assert.equal(parseInvoice(null), null);
  assert.equal(parseInvoice({ id: "i", status: "PAID", amount: 1 }), null);
  const e = parseInvoice({ id: "inv_1", external_id: "ha-x", status: "PAID", amount: 149000, paid_amount: 151500,
    paid_at: "2026-12-02T01:00:00Z", payment_method: "QR_CODE", payment_channel: "QRIS" });
  assert.deepEqual(e, { id: "inv_1", externalId: "ha-x", status: "PAID", amount: 149000, paidAt: "2026-12-02T01:00:00Z", method: "QR_CODE / QRIS" });
  assert.equal(isPaidStatus("PAID"), true);
  assert.equal(isPaidStatus("SETTLED"), true);
  assert.equal(isPaidStatus("EXPIRED"), false);
});

test("lifetime access never expires and is labelled permanent", async () => {
  const { tierLabel } = await import("../lib/billing/plans.ts");
  const life = accessFromSubscription({ plan: "lifetime", status: "active", trial_ends_at: null, current_period_end: iso(36500) }, NOW);
  assert.deepEqual(life, { hasAccess: true, tier: "lifetime", endsAt: null, daysLeft: null });
  assert.equal(tierLabel("lifetime"), "VIP Permanen");
  assert.equal(tierLabel("monthly"), PLANS.monthly.name);
  assert.equal(tierLabel("none"), "Tidak ada paket aktif");
});

test("signal validity helpers", async () => {
  const { minutesLeft, wibTime, toFeedSignal, SIGNAL_VALID_MINUTES } = await import("../lib/trading/v2/signal-feed.ts");
  assert.equal(SIGNAL_VALID_MINUTES, 60);
  const until = "2026-12-03T05:10:00Z";
  assert.equal(minutesLeft(until, Date.parse("2026-12-03T05:00:00Z")), 10);
  assert.equal(minutesLeft(until, Date.parse("2026-12-03T05:09:01Z")), 1);
  assert.equal(minutesLeft(until, Date.parse("2026-12-03T05:20:00Z")), 0);
  assert.equal(minutesLeft(null, 0), null);
  assert.equal(wibTime(until), "12.10");
  const row = { id: "x", symbol: "BTCUSDT", timeframe: "1h", side: "LONG", entry: "1", stop: "0.9", take_profit: "1.15", take_profit_2: null,
    leverage: 5, confidence: 60, status: "PENDING", signal_at: until, filled_at: null, closed_at: null, exit_price: null, result_r: null,
    result_pct: null, ambiguous: false, source: "live", valid_until: until };
  assert.equal(toFeedSignal(row).validUntil, until);
  assert.equal(toFeedSignal(row).followers, 0);
  assert.equal(toFeedSignal(row).following, false);
  assert.equal(toFeedSignal({ ...row, valid_until: undefined }).validUntil, null);
});

test("risk-based sizing never suggests more than 5x", async () => {
  const { sizeForRisk, leverageForRisk, stopDistancePct, MAX_LEVERAGE } = await import("../lib/trading/v2/signal-feed.ts");
  const s = { entry: 100, stop: 99.4 };            // 0.6% stop
  assert.ok(Math.abs(stopDistancePct(s) - 0.6) < 1e-9);
  assert.ok(Math.abs(sizeForRisk(s, 1) - 1 / 0.6) < 1e-9);
  assert.equal(leverageForRisk(s, 1), 2);
  assert.equal(leverageForRisk({ entry: 100, stop: 99.85 }, 1), null); // 0.15% stop needs 6.7x
  assert.equal(MAX_LEVERAGE, 5);
  assert.equal(leverageForRisk({ entry: 100, stop: 100 }, 1), null);
});

test("membership tiers are independent of billing interval and expire safely", async () => {
  const { membershipFromSubscription } = await import("../lib/billing/plans.ts");
  const paid = { plan: "monthly", status: "active", trial_ends_at: null, current_period_end: iso(20) };
  assert.equal(membershipFromSubscription(paid, NOW), "vip");
  assert.equal(membershipFromSubscription({...paid, vvip_until: iso(5)}, NOW), "vvip");
  assert.equal(membershipFromSubscription({...paid, vvip_until: iso(-1)}, NOW), "vip");
  assert.equal(membershipFromSubscription({...paid, current_period_end: iso(-1), vvip_until: iso(5)}, NOW), "none");
  assert.equal(membershipFromSubscription({...paid, status: "canceled", vvip_until: iso(5)}, NOW), "none");
  const trial = {plan:"trial",status:"trialing",trial_ends_at:iso(5),current_period_end:null};
  assert.equal(membershipFromSubscription(trial, NOW), "vip");
  assert.equal(membershipFromSubscription({...trial,vvip_until:iso(2)}, NOW), "vvip");
  assert.equal(membershipFromSubscription(null, NOW), "none");
});

test("remaining time stays in hours under two days and grace is VIP only", () => {
  const trial = (hours) => accessFromSubscription({
    plan: "trial", status: "trialing",
    trial_ends_at: new Date(NOW + hours * 3_600_000 - 1000).toISOString(),
    current_period_end: null,
  }, NOW);
  assert.equal(formatAccessLeft(trial(72), "id"), "sisa 3 hari");
  assert.equal(formatAccessLeft(trial(5), "id"), "5 jam lagi");
  assert.equal(formatAccessLeft(trial(0.4), "id"), "kurang dari 1 jam");
  assert.equal(trialStage(trial(70)), "welcome");
  assert.equal(trialStage(trial(30)), "mid");
  assert.equal(trialStage(trial(2)), "urgent");
  assert.equal(trialStage(accessFromSubscription({ plan: "trial", status: "expired", trial_ends_at: null, current_period_end: null }, NOW)), "free");
  const row = {
    plan: "trial", status: "expired", trial_ends_at: iso(-1), current_period_end: null,
    payment_grace_until: new Date(NOW + 2 * 3_600_000).toISOString(), vvip_until: iso(5),
  };
  const grace = accessFromSubscription(row, NOW);
  assert.equal(grace.hasAccess, true);
  assert.equal(grace.grace, true);
  assert.equal(grace.hoursLeft, 2);
  assert.equal(membershipFromSubscription(row, NOW), "vip");
  assert.equal(trialStage(grace), "grace");
  assert.equal(trialStage(accessFromSubscription({ plan: "trial", status: "expired", trial_ends_at: iso(-1), current_period_end: null }, NOW)), "winback");
});
