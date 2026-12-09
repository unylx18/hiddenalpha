import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CRYPTO_ENGINES, ENGINES, GOLD_ENGINES, LIVE_ENGINES, isCryptoEngine, isGoldEngine, leverageForRisk } from "../lib/trading/v2/signal-feed.ts";
import { journey } from "../lib/trading/v2/stake.ts";

const fn = readFileSync(new URL("../supabase/functions/gold-lab/index.ts", import.meta.url), "utf8");
const sql = readFileSync(new URL("../supabase/migrations/20261209210000_ha_gold_in_signals.sql", import.meta.url), "utf8");

test("gold engines are live feed engines with names, separate from crypto", () => {
  assert.deepEqual([...LIVE_ENGINES], [...CRYPTO_ENGINES, ...GOLD_ENGINES]);
  for (const e of GOLD_ENGINES) {
    assert.ok(ENGINES[e]?.name.startsWith("Gold"), e);
    assert.ok(isGoldEngine(e) && !isCryptoEngine(e), e);
    assert.match(sql, new RegExp(`'${e}'`), e);
    assert.match(fn, new RegExp(`id: "${e}"`), e);
  }
  assert.ok(isCryptoEngine("swing-4h") && !isGoldEngine("swing-4h"));
});

test("gold sizing allows up to 50x; crypto stays at 5x", () => {
  const gold = { symbol: "XAUUSDT", entry: 4000, stop: 3992 }; // 0.2% stop -> 5x for 1% risk
  assert.equal(leverageForRisk(gold, 1), 5);
  assert.equal(leverageForRisk({ ...gold, stop: 3996 }, 1), 10);
  assert.equal(leverageForRisk({ symbol: "BTCUSDT", entry: 100, stop: 99.9 }, 1), null);
});

test("each journey starts at $30,000 on its own", () => {
  const t = (id, r, at) => ({ id, resultR: r, filledAt: at, closedAt: at });
  const gold = journey([t("g1", 1, "2026-12-10T00:00:00Z")]);
  assert.equal(gold.start, 30_000);
  assert.equal(Math.round(gold.equity), 30_300);
});

test("gold-lab publishes every signal into ha_signals under its engine header", () => {
  assert.match(fn, /"x-engine": PUB\[engine\]\.id/);
  assert.match(fn, /pubWrite\(p\.engine, "ha_signals", "POST"/);
  assert.match(fn, /tier: "vip"/);
  assert.match(fn, /Hasil setelah spread broker XAUUSD/);
});
