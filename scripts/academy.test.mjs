import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { BADGES, MODULES, PASS_SCORE, badgesFor, nextBadge } from "../lib/academy/modules.ts";

test("12 modules: 1–6 VIP, 7–12 VVIP, each with a practice task", () => {
  assert.equal(MODULES.length, 12);
  MODULES.forEach((m, i) => { assert.equal(m.n, i + 1); assert.equal(m.tier, m.n <= 6 ? "vip" : "vvip"); assert.ok(m.practice.length > 60); });
});

test("badges unlock at 1/3/6/9/12 passed modules", () => {
  assert.deepEqual(BADGES.map(b => b.at), [1, 3, 6, 9, 12]);
  assert.equal(badgesFor(0).length, 0);
  assert.equal(badgesFor(5).length, 2);
  assert.equal(nextBadge(5)?.id, "technical-analyst");
  assert.equal(nextBadge(12), null);
  assert.equal(PASS_SCORE, 8);
});

test("the module tier split matches the database rule", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261209150000_ha_academy.sql", import.meta.url), "utf8");
  assert.match(sql, /p_module between 1 and 6 and public\.ha_has_access\(\)/);
  assert.match(sql, /p_module between 7 and 12 and public\.ha_has_vvip\(\)/);
  assert.match(sql, /pass := score \* 10 >= total \* 8/);
});

test("quiz answers are not in the public repository", () => {
  const files = readdirSync(new URL("../lib/academy/", import.meta.url));
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(`../lib/academy/${f}`, import.meta.url), "utf8"), /explanation|\ba: [0-3]\b/);
});

test("economic calendar is open to every signed-in account", async () => {
  const { needForPath } = await import("../lib/billing/tiers.ts");
  const { isAppPath } = await import("../lib/auth/routes.ts");
  assert.equal(needForPath("/calendar"), "free");
  assert.equal(isAppPath("/calendar"), true);
});
