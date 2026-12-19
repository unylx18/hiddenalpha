import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterOnboardingPath, onboardingFinishKey, parseOnboarding, signalMarket } from "../lib/account/prefs.ts";
import { readChecklist } from "../lib/account/checklist.ts";
import { xenditCheckoutEnabled } from "../lib/billing/xendit-config.ts";

test("onboarding routes beginners to a signal guide and experienced traders to radar", () => {
  assert.equal(afterOnboardingPath("new", "crypto"), "/signals?market=crypto&guide=1");
  assert.equal(afterOnboardingPath("new", "forex"), "/signals?market=gold&guide=1");
  assert.equal(afterOnboardingPath("new", "both"), "/signals?guide=1");
  assert.equal(afterOnboardingPath("experienced", "crypto"), "/radar");
  assert.equal(afterOnboardingPath("experienced", "both"), "/radar");
  assert.equal(afterOnboardingPath("experienced", "forex"), "/signals?market=gold");
  assert.equal(afterOnboardingPath("intermediate", "crypto"), "/signals?market=crypto");
  assert.equal(onboardingFinishKey("/signals?market=crypto&guide=1"), "finishGuide");
  assert.equal(onboardingFinishKey("/radar"), "finishRadar");
  assert.equal(onboardingFinishKey("/signals?market=gold"), "finishSignals");
  assert.equal(signalMarket("forex"), "gold");
  assert.equal(signalMarket("both"), null);
  assert.deepEqual(parseOnboarding({ markets: "crypto", experience: "new", riskPercent: 0.5, alerts: "granted" }), {
    markets: "crypto", experience: "new", riskPercent: 0.5,
  });
  assert.deepEqual(parseOnboarding({ riskPercent: 9 }), { markets: null, experience: null, riskPercent: null });
});

test("checklist flags ignore junk and remember dismiss", () => {
  assert.deepEqual(readChecklist(null), { dismissed: false, collapsed: false, signal: false, risk: false });
  assert.equal(readChecklist("nope").dismissed, false);
  assert.equal(readChecklist(JSON.stringify({ dismissed: true, signal: true })).dismissed, true);
  assert.equal(readChecklist(JSON.stringify({ dismissed: true, signal: true })).signal, true);
});

test("xendit checkout needs both server secrets", () => {
  assert.equal(xenditCheckoutEnabled("", "service"), false);
  assert.equal(xenditCheckoutEnabled("secret", ""), false);
  assert.equal(xenditCheckoutEnabled("secret", "service"), true);
});

test("trial migration records referrals before the trial and caps grace", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261219120000_ha_trial_referral_grace.sql", import.meta.url), "utf8");
  assert.match(sql, /select 72/);
  assert.match(sql, /select 168/);
  assert.match(sql, /select 2/);
  assert.match(sql, /insert into public\.referrals/);
  assert.match(sql, /payment_grace_used_at > now\(\) - interval '7 days'/);
  assert.match(sql, /o\.status = 'submitted'/);
  assert.doesNotMatch(sql, /sub\.status <> 'trialing'/);
});
