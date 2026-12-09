import { test } from "node:test";
import assert from "node:assert/strict";
import { clientIp, isDeviceId, newDeviceId } from "../lib/billing/trial-claim.ts";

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
