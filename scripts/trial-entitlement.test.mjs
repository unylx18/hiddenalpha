import test from "node:test";
import assert from "node:assert/strict";
import { accessFromSubscription, TRIAL_DAYS } from "../lib/billing/plans.ts";
import { isZeroedSignupTrial, shouldEnsureTrial, TRIAL_STAMP_WINDOW_MS } from "../lib/billing/trial.ts";

const CREATED = "2026-12-08T02:00:00.000Z";
const createdMs = Date.parse(CREATED);

test("a trial stamped at signup is expired and is the row we repair", () => {
  const sub = { plan: "trial", status: "trialing", trial_ends_at: CREATED, current_period_end: null };
  const access = accessFromSubscription(sub, createdMs + 60_000);
  assert.equal(access.hasAccess, false);
  assert.equal(access.tier, "none");
  assert.equal(shouldEnsureTrial(sub), true);
  assert.equal(isZeroedSignupTrial(sub, CREATED), true);
  assert.equal(TRIAL_STAMP_WINDOW_MS, 6 * 60 * 60 * 1000);
});

test("a real 7-day trial is access and is not rewritten", () => {
  const ends = new Date(createdMs + TRIAL_DAYS * 86_400_000).toISOString();
  const sub = { plan: "trial", status: "trialing", trial_ends_at: ends, current_period_end: null };
  const access = accessFromSubscription(sub, createdMs + 60_000);
  assert.equal(access.hasAccess, true);
  assert.equal(access.tier, "trial");
  assert.equal(access.daysLeft, 7);
  assert.equal(isZeroedSignupTrial(sub, CREATED), false);
});

test("a trial that actually ran out is not treated as a zeroed signup", () => {
  const ends = new Date(createdMs + TRIAL_DAYS * 86_400_000).toISOString();
  const sub = { plan: "trial", status: "trialing", trial_ends_at: ends, current_period_end: null };
  const after = accessFromSubscription(sub, createdMs + (TRIAL_DAYS + 1) * 86_400_000);
  assert.equal(after.hasAccess, false);
  assert.equal(isZeroedSignupTrial(sub, CREATED), false);
  assert.equal(shouldEnsureTrial(sub), true);
});

test("paid plans and a missing row", () => {
  assert.equal(shouldEnsureTrial(null), true);
  const paid = { plan: "monthly", status: "active", trial_ends_at: CREATED, current_period_end: "2026-12-01T00:00:00.000Z" };
  assert.equal(shouldEnsureTrial(paid), false);
  assert.equal(isZeroedSignupTrial(paid, CREATED), false);
  const lapsed = { plan: "yearly", status: "expired", trial_ends_at: null, current_period_end: CREATED };
  assert.equal(shouldEnsureTrial(lapsed), false);
});
