import assert from "node:assert/strict";
import test from "node:test";
import { JOURNEY } from "../lib/trading/v2/stake.ts";
import { marketPulse, toRadarRow } from "../lib/trading/v2/market-pulse.ts";
import { cancelReasonLabel, pendingValidityText } from "../lib/trading/v2/pending-validity.ts";
import { formatJourneyCapital, formatJourneyCompact, formatJourneyRisk } from "../lib/i18n/capital.ts";
import { dictionary } from "../lib/i18n/dictionary.ts";
import { leaves } from "../lib/i18n/leaves.ts";
import { pulseDetail, pulseHeadline } from "../lib/i18n/pulse-copy.ts";
import { cancelText, pendingText } from "../lib/i18n/trade-copy.ts";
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

test("radar, signal headers, and cancel reasons exist in both languages", () => {
  const id = dictionary.id;
  const en = dictionary.en;
  assert.equal(id.radar.mood.mixed, "Campur");
  assert.equal(en.radar.mood.mixed, "Mixed");
  assert.equal(id.radar.heatmapTitle(40), "Heatmap · 40 pair teramai");
  assert.equal(en.radar.heatmapTitle(40), "Heatmap · 40 most active pairs");
  assert.equal(id.radar.subtitle(830), "830 pasar futures · Diperbarui tiap 20 detik");
  assert.equal(en.radar.subtitle(830), "830 futures markets · Updates every 20s");
  assert.doesNotMatch(id.radar.subtitle(830), /futures markets/);
  assert.doesNotMatch(en.radar.heatmapTitle(40), /teramai/);

  const headers = ["timeHeader", "category", "pair", "side", "entry", "target", "stop", "status", "result"];
  for (const key of headers) {
    assert.equal(typeof id.signal[key], "string");
    assert.equal(typeof en.signal[key], "string");
    assert.ok(id.signal[key].trim().length > 0);
  }
  assert.notEqual(en.signal.timeHeader, id.signal.timeHeader);
  assert.notEqual(en.signal.category, id.signal.category);
  assert.notEqual(en.signal.side, id.signal.side);
  assert.notEqual(en.signal.result, id.signal.result);
  assert.equal(en.signal.sizeHeader("1"), "Size · 1% risk");
  assert.match(id.signal.sizeHeader("1"), /Ukuran/);

  assert.equal(id.trade.cancelMissed, "Harga lari tanpa menyentuh entry");
  assert.equal(en.trade.cancelMissed, "Price ran without touching entry");
  assert.equal(cancelText("id", "MISSED"), id.trade.cancelMissed);
  assert.equal(cancelText("en", "MISSED"), en.trade.cancelMissed);
  assert.equal(cancelText("id", "SL_BEFORE_ENTRY"), id.trade.cancelSl);
  assert.equal(cancelText("en", "SL_BEFORE_ENTRY"), en.trade.cancelSl);
  assert.equal(cancelText("id", "EXPIRED"), id.trade.cancelExpired);
  assert.equal(cancelText("en", "EXPIRED"), en.trade.cancelExpired);
  assert.equal(cancelText("en", null), en.trade.cancelOther);
  assert.equal(cancelText("id", "MISSED"), cancelReasonLabel("MISSED"));

  const pending = { side: "LONG", entry: 100, stop: 92, validUntil: "2026-12-04T04:00:00.000Z" };
  assert.equal(pendingText("id", pending), pendingValidityText(pending));
  assert.match(pendingText("en", pending), /Cancels if price/);
  assert.doesNotMatch(pendingText("en", pending), /Batal jika/);

  assert.equal(id.auth.processing, "Memproses…");
  assert.equal(en.auth.processing, "Processing…");
  assert.equal(id.billing.processing, "Memproses…");
  assert.equal(en.billing.processing, "Processing…");
});

test("radar pulse copy follows the locale and keeps the Indonesian wording", () => {
  const row = (symbol, last, pct, turnover) => toRadarRow({
    symbol, lastPrice: String(last), price24hPcnt: String(pct), turnover24h: String(turnover),
    highPrice24h: String(last * 1.05), lowPrice24h: String(last * 0.95), fundingRate: "0.0001", openInterestValue: "1000000",
  }, 480);
  const pulse = marketPulse([
    row("BTCUSDT", 100, 0.03, 9e9), row("AAUSDT", 1, 0.02, 1e8),
    row("BBUSDT", 1, 0.01, 1e8), row("CCUSDT", 1, -0.01, 1e8),
  ]);
  assert.equal(pulseHeadline("id", pulse.mood), pulse.headline);
  assert.equal(pulseDetail("id", pulse), pulse.detail);
  assert.notEqual(pulseHeadline("en", pulse.mood), pulse.headline);
  assert.doesNotMatch(pulseDetail("en", pulse), /pair naik|funding rata-rata/);
  assert.match(pulseDetail("en", pulse), /BTC/);
});
