import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isAppPath } from "../lib/auth/routes.ts";
import { needForPath, allows } from "../lib/billing/tiers.ts";
import { dictionary } from "../lib/i18n/dictionary.ts";

test("news requires login but not a subscription", () => {
  assert.equal(isAppPath("/news"), true);
  assert.equal(isAppPath("/news/article"), true);
  assert.equal(isAppPath("/newspaper"), false);
  assert.equal(needForPath("/news"), "free");
  assert.equal(needForPath("/outlook"), "vip");
  for (const membership of ["free","vip","vvip"]) assert.equal(allows(membership,needForPath("/news")),true);
});
test("news is discoverable in both locales and navigation", () => {
  assert.equal(dictionary.id.nav.news,"News");
  assert.equal(dictionary.en.nav.news,"News");
  for (const path of ["terminal-navigation","app-shell","global-search"]) {
    assert.match(readFileSync(new URL("../components/v2/"+path+".tsx",import.meta.url),"utf8"),/\/news/);
  }
});
test("news migration uses RLS and private media", () => {
  const sql=readFileSync(new URL("../supabase/migrations/20261210024308_ha_news.sql",import.meta.url),"utf8");
  assert.match(sql,/enable row level security/);
  assert.match(sql,/for select to authenticated using \(published and/);
  assert.match(sql,/for all to authenticated using \(\(select public.ha_is_admin\(\)\)\) with check/);
  assert.match(sql,/'ha-news', 'ha-news', false/);
  assert.match(sql,/n\.published and n\.image_path = storage\.objects\.name/);
});
