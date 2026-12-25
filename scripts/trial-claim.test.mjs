import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanVipCode, clientIp, isDeviceId, newDeviceId, redeemedDays } from "../lib/billing/trial-claim.ts";

const h = (map) => ({ get: (k) => map[k] ?? null });

test("device ids match the database pattern", () => {
  assert.equal(isDeviceId(newDeviceId()), true);
  assert.equal(isDeviceId("short"), false);
  assert.equal(isDeviceId("a".repeat(81)), false);
  assert.equal(isDeviceId("abc def ghi jkl mno p"), false);
});

test("client ip prefers x-real-ip, groups IPv6 by /64 and rejects junk", () => {
  assert.equal(clientIp(h({ "x-real-ip": "36.70.1.2", "x-forwarded-for": "1.1.1.1" })), "36.70.1.2");
  assert.equal(clientIp(h({ "x-forwarded-for": "114.4.5.6, 10.0.0.1" })), "114.4.5.6");
  assert.equal(clientIp(h({ "x-real-ip": "2001:db8:1:2:3:4:5:6" })), "2001:db8:1:2::/64");
  assert.equal(clientIp(h({ "x-real-ip": "<script>" })), null);
  assert.equal(clientIp(h({})), null);
});

test("vip codes are cleaned and results are read", () => {
  assert.equal(cleanVipCode(" alpha3 "), "ALPHA3");
  assert.equal(cleanVipCode("HA-AB12-CD34-EF56"), "HA-AB12-CD34-EF56");
  assert.equal(cleanVipCode("<b>"), null);
  assert.equal(cleanVipCode(undefined), null);
  assert.deepEqual(redeemedDays("redeemed_days_vip_3"), { tier: "VIP", days: 3 });
  assert.equal(redeemedDays("redeemed_lifetime"), null);
});

test("the database gives new accounts no VIP without an invite or a code", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261225120000_ha_vip_codes.sql", import.meta.url), "utf8");
  assert.match(sql, /return 'no_invite'/);
  assert.match(sql, /return 'use_app'/);
  assert.match(sql, /referral_trial_hours\(\)\nreturns integer[^;]*select 72/);
  assert.match(sql, /grant execute on function public\.ha_redeem_trial_code\(uuid, text, text\[\]\) to service_role;/);
});
