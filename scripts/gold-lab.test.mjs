import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { needForPath } from "../lib/billing/tiers.ts";
import { isAppPath } from "../lib/auth/routes.ts";

const page = readFileSync(new URL("../components/v2/gold-lab.tsx", import.meta.url), "utf8");
const fn = readFileSync(new URL("../supabase/functions/gold-lab/index.ts", import.meta.url), "utf8");
const push = readFileSync(new URL("../supabase/functions/push-notify/index.ts", import.meta.url), "utf8");

test("/gold is an app page that needs VIP", () => {
  assert.equal(needForPath("/gold"), "vip");
  assert.ok(isAppPath("/gold"));
});

test("Gold Lab shows every engine with both before-cost and after-spread results", () => {
  for (const e of ["grid15", "sc15", "sc5", "ny5", "h4", "d1"]) {
    assert.match(page, new RegExp(`${e}: \\{ n: \\d+, perDay: [\\d.]+, wrG: \\d+, avgG: -?[\\d.]+, wrN: \\d+, avgN: -?[\\d.]+ \\}`), e);
    assert.match(fn, new RegExp(`"${e}"`), e);
    assert.match(push, new RegExp(`${e}: "`), e);
  }
  assert.match(page, /Gold Grid \(risiko tinggi\)/);
  assert.match(page, /Setelah spread broker/);
  assert.match(page, /eksperimental/);
});

test("Gold Lab is opt-in and warns about the losing engines", () => {
  assert.match(page, /ha_gold_lab_set_optin/);
  assert.match(page, /rugi setelah biaya/);
  assert.match(page, /Hard stop wajib/);
});

test("the engine stores gross and net R and pauses around high-impact news", () => {
  assert.match(fn, /gross_r/);
  assert.match(fn, /net_r/);
  assert.match(fn, /ha_gold_lab_news_block/);
  assert.match(fn, /ha_verify_cron_secret/);
});
