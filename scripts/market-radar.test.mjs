import test from "node:test";
import assert from "node:assert/strict";
import { toRadarRow, marketPulse, funding8h, isPerpSymbol, compactUsd, formatPrice } from "../lib/trading/v2/market-pulse.ts";
import { squarify } from "../lib/trading/v2/treemap.ts";
import { decodeTerminalLink, parseTerminalPrefs } from "../lib/trading/v2/terminal-preferences.ts";

const raw = (symbol, last, pct, turnover, funding = "0.0001", extra = {}) => ({
  symbol, lastPrice: String(last), price24hPcnt: String(pct), turnover24h: String(turnover),
  highPrice24h: String(last * 1.05), lowPrice24h: String(last * 0.95), fundingRate: funding, openInterestValue: "1000000", ...extra,
});

test("only USDT perpetual symbols pass", () => {
  for (const s of ["BTCUSDT", "1000PEPEUSDT", "SUIUSDT"]) assert.equal(isPerpSymbol(s), true, s);
  for (const s of ["BTCUSDT-27DEC24", "BTCUSD", "btcusdt", "../etc", "BTCPERP", ""]) assert.equal(isPerpSymbol(s), false, s);
});

test("ticker normalisation rejects junk and computes range position", () => {
  const r = toRadarRow(raw("ETHUSDT", 100, 0.0123, 5e8), 480);
  assert.equal(r.base, "ETH");
  assert.ok(Math.abs(r.change24h - 1.23) < 1e-9);
  assert.equal(r.fundingHours, 8);
  assert.ok(Math.abs(r.rangePos - 0.5) < 1e-9);
  assert.equal(toRadarRow(raw("ETHUSDT", 0, 0.01, 5e8)), null);
  assert.equal(toRadarRow(raw("ETHUSDT", 100, 0.01, 0)), null);
  assert.equal(toRadarRow(raw("ETH-26JUN26", 100, 0.01, 5e8)), null);
});

test("funding is normalised to 8 hours", () => {
  assert.equal(funding8h({ funding: 0.0001, fundingHours: 8 }), 0.0001);
  assert.ok(Math.abs(funding8h({ funding: 0.0001, fundingHours: 4 }) - 0.0002) < 1e-12);
  assert.equal(funding8h({ funding: null, fundingHours: 8 }), null);
});

test("market pulse: breadth, weighting and mood", () => {
  const up = [toRadarRow(raw("BTCUSDT", 100, 0.03, 9e9), 480), toRadarRow(raw("AAUSDT", 1, 0.02, 1e8), 480), toRadarRow(raw("BBUSDT", 1, 0.01, 1e8), 480), toRadarRow(raw("CCUSDT", 1, -0.01, 1e8), 480)];
  const p = marketPulse(up);
  assert.equal(p.pairs, 4); assert.equal(p.advancing, 3); assert.equal(p.declining, 1);
  assert.equal(p.mood, "risk-on");
  assert.ok(p.weightedChange > 2.5);
  assert.ok(Math.abs(p.btcChange - 3) < 1e-9);
  assert.match(p.detail, /75% dari 4 pair naik/);
  const down = up.map(r => ({ ...r, change24h: -Math.abs(r.change24h) }));
  assert.equal(marketPulse(down).mood, "risk-off");
  assert.equal(marketPulse([]).pairs, 0);
});

test("pulse averages ignore thin pairs and clip spikes", () => {
  const rows = [
    toRadarRow(raw("BTCUSDT", 100, -0.01, 9e9), 480), toRadarRow(raw("ETHUSDT", 10, -0.01, 3e9), 480),
    toRadarRow(raw("SOLUSDT", 10, -0.01, 1e9), 480), toRadarRow(raw("XRPUSDT", 1, -0.01, 5e8), 480),
    toRadarRow(raw("DOGEUSDT", 1, -0.01, 3e8), 480),
    toRadarRow(raw("MEMEUSDT", 1, 0.92, 1e7, "-0.02"), 60), // thin, +92%, -2%/1h funding
  ];
  const p = marketPulse(rows);
  assert.ok(p.weightedChange < 0, "a thin meme spike must not flip the market average");
  assert.ok(Math.abs(p.avgFunding8h - 0.0001) < 1e-9);
  assert.equal(p.extremeFunding, 1);
});

test("formatting helpers", () => {
  assert.equal(compactUsd(1_234_000_000), "$1.23B");
  assert.equal(compactUsd(45_600_000), "$45.6M");
  assert.equal(compactUsd(null), "—");
  assert.equal(formatPrice(0.00001234), "0.00001234");
  assert.equal(formatPrice(59547.7), "59,547.70");
});

test("treemap fills the box without overlap", () => {
  const items = [50, 30, 10, 5, 3, 2].map((v, i) => ({ v, i }));
  const tiles = squarify(items, x => x.v, { x: 0, y: 0, w: 600, h: 400 });
  assert.equal(tiles.length, 6);
  const area = tiles.reduce((s, t) => s + t.w * t.h, 0);
  assert.ok(Math.abs(area - 240000) < 1e-6);
  for (const t of tiles) { assert.ok(t.x >= -1e-9 && t.y >= -1e-9 && t.x + t.w <= 600 + 1e-6 && t.y + t.h <= 400 + 1e-6); }
  // areas are proportional to values
  assert.ok(Math.abs(tiles[0].w * tiles[0].h / 240000 - 0.5) < 1e-9);
  assert.deepEqual(squarify([], x => x, { x: 0, y: 0, w: 10, h: 10 }), []);
});

test("terminal deep links accept any perpetual, nothing else", () => {
  assert.deepEqual(decodeTerminalLink("?symbol=pepeusdt&tf=4h"), { symbol: "PEPEUSDT", timeframe: "4h" });
  assert.deepEqual(decodeTerminalLink("?symbol=XAUUSD"), { symbol: "XAUUSD", timeframe: "1h" });
  assert.equal(decodeTerminalLink("?symbol=../../x"), null);
  assert.equal(decodeTerminalLink("?tf=1h"), null);
  assert.deepEqual(parseTerminalPrefs(JSON.stringify({ symbol: "WIFUSDT", timeframe: "15m" })), { symbol: "WIFUSDT", timeframe: "15m" });
});
