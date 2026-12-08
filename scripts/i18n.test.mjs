import assert from "node:assert/strict";
import test from "node:test";
import { JOURNEY } from "../lib/trading/v2/stake.ts";
import { formatJourneyCapital, formatJourneyCompact, formatJourneyRisk } from "../lib/i18n/capital.ts";
import { dictionary } from "../lib/i18n/dictionary.ts";
import { leaves } from "../lib/i18n/leaves.ts";
import {
  DEFAULT_LOCALE, localeCookie, parseLocale, readLocaleFromCookieHeader, resolveLocalePreference,
} from "../lib/i18n/locale.ts";

test("language preference defaults to Indonesian and prefers the profile", () => {
  assert.equal(DEFAULT_LOCALE, "id");
  assert.equal(parseLocale("id"), "id");
  assert.equal(parseLocale("EN"), "en");
  assert.equal(parseLocale("en-US"), "en");
  assert.equal(parseLocale("id-ID"), "id");
  assert.equal(parseLocale("fr"), null);
  assert.equal(parseLocale(null), null);
  assert.equal(resolveLocalePreference({}), "id");
  assert.equal(resolveLocalePreference({ cookie: "en" }), "en");
  assert.equal(resolveLocalePreference({ profile: "en", cookie: "id", storage: "id" }), "en");
  assert.equal(resolveLocalePreference({ profile: "nope", cookie: null, storage: "en" }), "en");
  assert.equal(resolveLocalePreference({ profile: "", cookie: "bad", storage: "id" }), "id");
});

test("locale cookie round-trips", () => {
  const baked = localeCookie("en", true);
  assert.match(baked, /^ha_locale=en;/);
  assert.match(baked, /Secure/);
  assert.equal(readLocaleFromCookieHeader(baked), "en");
  assert.equal(readLocaleFromCookieHeader("other=1; ha_locale=id"), "id");
  assert.equal(readLocaleFromCookieHeader(""), null);
  assert.equal(readLocaleFromCookieHeader("ha_locale=fr"), null);
});

test("id and en dictionaries have the same keys and no empty strings", () => {
  const idLeaves = leaves(dictionary.id);
  const enLeaves = leaves(dictionary.en);
  assert.deepEqual(idLeaves.map(leaf => leaf.path), enLeaves.map(leaf => leaf.path));
  assert.deepEqual(idLeaves.map(leaf => leaf.kind), enLeaves.map(leaf => leaf.kind));
  assert.ok(idLeaves.length > 100);
  const walk = (value) => {
    if (typeof value === "string") assert.ok(value.trim().length > 0);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === "object") Object.values(value).forEach(walk);
  };
  walk(dictionary.id);
  walk(dictionary.en);
});

test("simulated starting capital is JOURNEY.start in both languages", () => {
  assert.equal(JOURNEY.start, 30_000);
  assert.equal(formatJourneyCapital("id"), "$30.000");
  assert.equal(formatJourneyCapital("en"), "$30,000");
  assert.equal(formatJourneyCompact("id"), "$30rb");
  assert.equal(formatJourneyCompact("en"), "$30k");
  const risk = formatJourneyRisk("id");
  const idNote = dictionary.id.capital.simNote(formatJourneyCapital("id"), risk);
  const enNote = dictionary.en.capital.simNote(formatJourneyCapital("en"), formatJourneyRisk("en"));
  const idJourney = dictionary.id.capital.journeyNote(formatJourneyCapital("id"), risk);
  const enJourney = dictionary.en.capital.journeyNote(formatJourneyCapital("en"), formatJourneyRisk("en"));
  assert.match(idNote, /\$30\.000/);
  assert.match(enNote, /\$30,000/);
  assert.match(idJourney, /\$30\.000/);
  assert.match(enJourney, /\$30,000/);
  for (const text of [idNote, enNote, idJourney, enJourney]) {
    assert.doesNotMatch(text, /\$10\.000|\$10,000|10\.000/);
  }
  const blob = JSON.stringify(dictionary, (_key, value) => typeof value === "function" ? value.toString() : value);
  assert.doesNotMatch(blob, /\$10\.000|\$10,000|simulasi modal \$10/);
  assert.match(dictionary.id.signal.simulated, /Simulasi/);
  assert.equal(dictionary.en.signal.simulated, "Simulated");
  assert.match(dictionary.id.signal.floatingIncluded, /floating P\/L/);
  assert.match(dictionary.en.signal.floatingIncluded, /floating P\/L/);
  assert.match(dictionary.id.signal.executionTitle("$30.000", "1"), /floating P\/L/);
  assert.match(dictionary.en.signal.executionTitle("$30,000", "1"), /floating P\/L/);
});
