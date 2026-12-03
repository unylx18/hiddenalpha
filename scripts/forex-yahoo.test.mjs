import test from "node:test";
import assert from "node:assert/strict";
import { groupCandles, isFxPair, parseYahooChart } from "../lib/market-data/forex-yahoo.ts";

const H = 3_600_000;
const t0 = Date.UTC(2026, 11, 1, 0) / 1000;

test("yahoo chart parsing skips null rows and keeps OHLC consistent", () => {
  const rows = parseYahooChart({ chart: { result: [{ timestamp: [t0, t0 + 3600, t0 + 7200],
    indicators: { quote: [{ open: [1.1, null, 1.2], high: [1.15, 1.2, 1.25], low: [1.05, 1.1, 1.19], close: [1.12, 1.15, 1.21] }] } }] } });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].volume.toFixed(2), "0.10");
  assert.throws(() => parseYahooChart({ chart: { result: null, error: { description: "No data" } } }), /No data/);
});

test("grouping 1h into 4h keeps only complete buckets", () => {
  const base = Date.UTC(2026, 11, 1, 0);
  const rows = Array.from({ length: 6 }, (_, i) => ({ openTime: base + i * H, timestamp: "", open: 1 + i, high: 2 + i, low: 0.5 + i, close: 1.5 + i, volume: 1 }));
  const g = groupCandles(rows, 4 * H, 4);
  assert.equal(g.length, 1);
  assert.deepEqual([g[0].open, g[0].close, g[0].high, g[0].low, g[0].volume], [1, 4.5, 5, 0.5, 4]);
});

test("pair allowlist", () => {
  assert.ok(isFxPair("EURUSD"));
  assert.ok(!isFxPair("BTCUSDT"));
});
