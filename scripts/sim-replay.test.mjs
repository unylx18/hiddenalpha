import assert from "node:assert/strict";
import test from "node:test";
import { intradayCandidates, selectCandidates, swingCandidates, trendCandidates } from "../lib/trading/sim/crypto.ts";
import { goldSim } from "../lib/trading/sim/gold.ts";

const M = 60_000, H = 60 * M, D = 24 * H;
function series(ms, n, start, p0 = 100, vol = 0.004, seed = 7) {
  const out = []; let p = p0;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < n; i++) {
    const o = p, c = o * (1 + (rnd() - 0.5) * vol * 2 + 0.0001);
    out.push({ t: start + i * ms, o, h: Math.max(o, c) * (1 + rnd() * vol), l: Math.min(o, c) * (1 - rnd() * vol), c, v: 100 + rnd() * 100 });
    p = c;
  }
  return out;
}
const from = Date.UTC(2026, 5, 3);

test("intraday replay only sees closed candles and never fills before the signal", () => {
  const bars = series(15 * M, 3000, from - 1000 * 15 * M);
  const rows = intradayCandidates("BTCUSDT", bars, from, from + 15 * D);
  assert.ok(rows.length > 0);
  for (const r of rows) {
    assert.ok(Date.parse(r.signal_at) >= from);
    if (r.filled_at) assert.ok(Date.parse(r.filled_at) >= Date.parse(r.signal_at));
    if (r.closed_at) assert.ok(Date.parse(r.closed_at) > Date.parse(r.signal_at));
    if (r.status === "WIN" || r.status === "LOSS") assert.equal(typeof r.result_r, "number");
    if (r.status === "LOSS") assert.ok(r.result_r >= -1.2, `loss beyond the stop: ${r.result_r}`);
  }
});

test("book rules keep one position per symbol and respect the cooldown", () => {
  const bars = series(15 * M, 3000, from - 1000 * 15 * M);
  const picked = selectCandidates("intraday-15m", intradayCandidates("BTCUSDT", bars, from, from + 15 * D));
  for (let i = 1; i < picked.length; i++) {
    const prev = picked[i - 1];
    assert.ok(!prev.closed_at || Date.parse(prev.closed_at) <= Date.parse(picked[i].signal_at), "overlapping position on one symbol");
  }
});

test("swing, trend and gold replays produce settled rows", () => {
  const b4 = series(4 * H, 1500, from - 320 * 4 * H, 100, 0.01), h1 = series(H, 4500, from, 100, 0.005);
  assert.ok(swingCandidates("ETHUSDT", b4, h1, from, from + 150 * D).some(r => r.status !== "OPEN"));
  const d = series(D, 460, from - 260 * D, 100, 0.03);
  for (const r of trendCandidates("ETHUSDT", d, h1, from, from + 150 * D)) assert.equal(r.filled_at, r.signal_at);
  const gs = Date.UTC(2026, 5, 9);
  const data = { k5: series(5 * M, 20000, gs - D), k15: series(15 * M, 8000, gs - 14 * D), k60: series(H, 2500, gs - 14 * D), k240: series(4 * H, 700, gs - 50 * D), kD: series(D, 200, gs - 60 * D) };
  const rows = goldSim("sc5", data, gs, gs + 50 * D);
  assert.ok(rows.length > 0);
  for (let i = 1; i < rows.length; i++) assert.ok(!rows[i - 1].closed_at || Date.parse(rows[i].signal_at) >= Date.parse(rows[i - 1].closed_at) - 5 * M, "gold engine held two trades at once");
});
