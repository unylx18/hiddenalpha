import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { isAppPath } from "../lib/auth/routes.ts";
import { needForPath } from "../lib/billing/tiers.ts";
import { GUIDE, GUIDE_SLUGS, QUICK_START, examplePosition, guideForPath, mergeGuideDone, parseGuideDone } from "../lib/guide/chapters.ts";
import { guideContent } from "../lib/guide/content.ts";
import { leaves } from "../lib/i18n/leaves.ts";
import { parseOnboarding } from "../lib/account/prefs.ts";

const text = value => Array.isArray(value) ? value.flatMap(text) : value && typeof value === "object" ? Object.values(value).flatMap(text) : [value];

test("every chapter has a page, and both languages cover the same chapters", () => {
  assert.deepEqual([QUICK_START, ...GUIDE.map(c => c.slug)], [...GUIDE_SLUGS]);
  assert.deepEqual(Object.keys(guideContent.id.chapters).sort(), GUIDE.map(c => c.slug).sort());
  for (const c of GUIDE) {
    assert.ok(existsSync(new URL(`../app/(app)${c.page}/page.tsx`, import.meta.url)), `${c.page} exists`);
  }
  assert.deepEqual(leaves(guideContent.en), leaves(guideContent.id));
  for (const locale of ["id", "en"]) for (const v of text(guideContent[locale])) if (typeof v === "string") assert.ok(v.trim(), `empty ${locale} text`);
});

test("the guide stays short: one line per step, page and mark", () => {
  const words = v => v.split(/\s+/).length;
  for (const locale of ["id", "en"]) {
    const g = guideContent[locale];
    assert.equal(g.quick.length, 3);
    for (const q of g.quick) assert.ok(words(q.text) <= 20, q.text);
    for (const c of Object.values(g.chapters)) { assert.ok(words(c.short) <= 8, c.short); assert.ok(words(c.note) <= 24, c.note); }
    for (const m of Object.values(g.marks).flat()) assert.ok(words(m.text) <= 9, m.text);
  }
});

test("the guide stays open without a plan but needs a login", () => {
  assert.equal(needForPath("/guide/news"), "free");
  assert.ok(isAppPath("/guide"));
  assert.equal(guideForPath("/news")?.slug, "news");
  assert.equal(guideForPath("/signals/abc"), null);
  assert.equal(guideForPath("/guide"), null);
});

test("progress ignores junk, and merges devices", () => {
  assert.deepEqual(parseGuideDone("news"), []);
  assert.deepEqual(parseGuideDone(["news", "nope", "radar", "news", 3]), ["radar", "news"]);
  assert.deepEqual(mergeGuideDone(["news"], ["mulai", "news"]), ["mulai", "news"]);
  assert.deepEqual(parseOnboarding({ guide: ["risiko", "x"] }).guide, ["risiko"]);
});

test("position size example is right", () => {
  assert.deepEqual(examplePosition(1000, 1, 2), { loss: 10, position: 500 });
  assert.deepEqual(examplePosition(1000, 1, 5), { loss: 10, position: 200 });
  assert.equal(examplePosition(1000, 1, 0).position, 0);
});

test("the guide never promises profit", () => {
  for (const locale of ["id", "en"]) {
    const all = text(guideContent[locale]).join("\n").toLowerCase();
    assert.doesNotMatch(all, /pasti untung|dijamin|guaranteed|risk-free|tanpa risiko/);
  }
});
