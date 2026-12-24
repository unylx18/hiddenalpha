import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { isAppPath } from "../lib/auth/routes.ts";
import { needForPath } from "../lib/billing/tiers.ts";
import { GUIDE, GUIDE_SLUGS, examplePosition, guideForPath, isGuideSlug, mergeGuideDone, nextChapter, parseGuideDone } from "../lib/guide/chapters.ts";
import { guideContent } from "../lib/guide/content.ts";
import { leaves } from "../lib/i18n/leaves.ts";
import { parseOnboarding } from "../lib/account/prefs.ts";

const text = value => Array.isArray(value) ? value.flatMap(text) : value && typeof value === "object" ? Object.values(value).flatMap(text) : [value];

test("every chapter has a page, and both languages cover the same chapters", () => {
  assert.deepEqual(GUIDE.map(c => c.slug), [...GUIDE_SLUGS]);
  assert.deepEqual(Object.keys(guideContent.id.chapters).sort(), [...GUIDE_SLUGS].sort());
  for (const c of GUIDE) {
    for (const href of [c.page, c.practice.split("?")[0]]) assert.ok(existsSync(new URL(`../app/(app)${href}/page.tsx`, import.meta.url)), `${href} exists`);
  }
  // Numbers (the quiz answers) are compared below; leaves() only accepts text.
  const strip = c => JSON.parse(JSON.stringify(c, (_, v) => typeof v === "number" ? String(v) : v));
  assert.deepEqual(leaves(strip(guideContent.en)), leaves(strip(guideContent.id)));
  for (const locale of ["id", "en"]) for (const v of text(guideContent[locale])) if (typeof v === "string") assert.ok(v.trim(), `empty ${locale} text`);
});

test("quiz answers exist and match across languages; glossary links resolve", () => {
  for (const slug of GUIDE_SLUGS) {
    const id = guideContent.id.chapters[slug].quiz, en = guideContent.en.chapters[slug].quiz;
    assert.equal(id.answer, en.answer, slug);
    assert.ok(id.options[id.answer], slug);
  }
  for (const locale of ["id", "en"]) for (const g of guideContent[locale].glossary) assert.ok(isGuideSlug(g.chapter), g.term);
});

test("the guide stays open without a plan but needs a login", () => {
  assert.equal(needForPath("/guide/news"), "free");
  assert.ok(isAppPath("/guide"));
  assert.equal(guideForPath("/news")?.slug, "news");
  assert.equal(guideForPath("/signals/abc"), null);
  assert.equal(guideForPath("/guide"), null);
});

test("progress ignores junk, merges devices and finds the next chapter", () => {
  assert.deepEqual(parseGuideDone("news"), []);
  assert.deepEqual(parseGuideDone(["news", "nope", "radar", "news", 3]), ["radar", "news"]);
  assert.deepEqual(mergeGuideDone(["news"], ["mulai", "news"]), ["mulai", "news"]);
  assert.equal(nextChapter([])?.slug, "mulai");
  assert.equal(nextChapter(["mulai", "sinyal"])?.slug, "radar");
  assert.equal(nextChapter(GUIDE_SLUGS), null);
  assert.deepEqual(parseOnboarding({ guide: ["risiko", "x"] }).guide, ["risiko"]);
});

test("position size examples used in the risk chapter are right", () => {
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
