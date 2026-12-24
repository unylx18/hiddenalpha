import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { canSubmitProof, isExpiredOrder, isOpenOrder, orderAmount, orderAmountRaw, orderErrorKey, proofKey } from "../lib/billing/manual.ts";
import { PLANS } from "../lib/billing/plans.ts";
import { needForPath, allows, signalTier } from "../lib/billing/tiers.ts";

test("amounts show the unique code / USDT cents", () => {
  assert.equal(orderAmount({ method: "qris", amount_idr: 149237, amount_usdt: null }), "Rp149.237");
  assert.equal(orderAmountRaw({ method: "bank", amount_idr: 1500412, amount_usdt: null }), "1500412");
  assert.equal(orderAmount({ method: "usdt", amount_idr: 149000, amount_usdt: "10.37" }), "10.37 USDT");
});

test("open orders expire", () => {
  const now = Date.parse("2026-12-09T00:00:00Z");
  assert.equal(isOpenOrder({ status: "awaiting_payment", expires_at: "2026-12-09T01:00:00Z" }, now), true);
  assert.equal(isOpenOrder({ status: "awaiting_payment", expires_at: "2026-12-08T23:00:00Z" }, now), false);
  assert.equal(isOpenOrder({ status: "submitted", expires_at: "2026-12-09T01:00:00Z" }, now), false);
});

test("an expired order still accepts a proof, a closed one does not", () => {
  const now = Date.parse("2026-12-09T00:00:00Z");
  const late = { status: "awaiting_payment", expires_at: "2026-12-08T23:00:00Z" };
  assert.equal(isExpiredOrder(late, now), true);
  assert.equal(isExpiredOrder({ ...late, expires_at: "2026-12-09T01:00:00Z" }, now), false);
  assert.equal(isExpiredOrder({ ...late, status: "submitted" }, now), false);
  assert.equal(canSubmitProof(late), true);
  for (const status of ["expired", "rejected"]) assert.equal(canSubmitProof({ status }), true, status);
  for (const status of ["submitted", "approved", "cancelled"]) assert.equal(canSubmitProof({ status }), false, status);
  const sql = readFileSync(new URL("../supabase/migrations/20261224140000_ha_trial_referral_grace.sql", import.meta.url), "utf8");
  assert.match(sql, /o\.status not in \('awaiting_payment', 'rejected', 'expired'\)/);
});

test("proof keys stay inside the user's folder with a safe extension", () => {
  assert.equal(proofKey("u1", "o1", "bukti.JPEG", 5), "u1/o1-5.jpg");
  assert.equal(proofKey("u1", "o1", "x.exe", 5), "u1/o1-5.jpg");
  assert.equal(proofKey("u1", "o1", "a.pdf", 5), "u1/o1-5.pdf");
});

test("rpc errors map to messages", () => {
  assert.equal(orderErrorKey("Too many orders today"), "rate");
  assert.equal(orderErrorKey("Payment method unavailable"), "method");
  assert.equal(orderErrorKey("boom"), "generic");
});

test("UI prices match the database price list", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261209100000_ha_tiers_billing_push.sql", import.meta.url), "utf8");
  for (const p of Object.values(PLANS)) {
    const re = new RegExp(`\\('${p.id}',\\s*${p.priceIdr},\\s*${p.months},\\s*'${p.tier}'\\)`);
    assert.match(sql, re, p.id);
  }
});

test("page and signal tiers", () => {
  assert.equal(needForPath("/radar"), "free");
  assert.equal(needForPath("/signals/abc"), "free");
  assert.equal(needForPath("/terminal"), "vip");
  assert.equal(needForPath("/analyst"), "vvip");
  assert.equal(allows("none", "vip"), false);
  assert.equal(allows("vip", "vvip"), false);
  assert.equal(allows("vvip", "vip"), true);
  assert.equal(signalTier("swing-4h"), "vvip");
  assert.equal(signalTier("trend-d1"), "vvip");
  assert.equal(signalTier("intraday-15m"), "vip");
});
