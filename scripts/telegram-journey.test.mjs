import assert from "node:assert/strict";
import test from "node:test";

globalThis.Deno = { env: { get: () => "" }, serve() {} };
const { formatClosed, journeyFor } = await import("../supabase/functions/telegram-bot/index.ts");
const { journey } = await import("../lib/trading/v2/stake.ts");
const { ACTIVE_MODEL_ENGINES } = await import("../lib/trading/v2/strategy-account.ts");

const row = (id, r, day, extra = {}) => ({ id, result_r: r, signal_at: `2026-12-${day}T00:00:00Z`, filled_at: `2026-12-${day}T00:00:00Z`, closed_at: `2026-12-${day}T12:00:00Z`, ...extra });
const live = [row("l1", -1, "05"), row("l2", 2, "06")], sim = [row("s1", 3, "01"), row("s2", -1, "02")];
const urls = [];
globalThis.fetch = async url => {
  urls.push(decodeURIComponent(url));
  return new Response(JSON.stringify(url.includes("ha_sim_signals") ? sim : live));
};
const signal = { id: "l2", symbol: "BTCUSDT", side: "LONG", engine: "swing-4h", timeframe: "4h", exit_reason: "trail", ...live[1] };

test("telegram shows the website balance: simulated months plus live", async () => {
  const j = await journeyFor("l2", "swing-4h");
  const site = journey([...live, ...sim].map(t => ({ id: t.id, resultR: t.result_r, filledAt: t.filled_at, closedAt: t.closed_at })));
  assert.ok(Math.abs(j.equity - site.equity) < 1e-6);
  assert.ok(Math.abs(j.pnl - site.byId.get("l2")) < 1e-6);
  for (const e of ACTIVE_MODEL_ENGINES.filter(e => !e.startsWith("gold-"))) assert.ok(urls.every(u => u.includes(e)));
  assert.match(formatClosed(signal, j), /simulasi, setelah itu sinyal live/);
});

test("the result still goes out when the balance cannot be read", async () => {
  assert.equal(await journeyFor("missing", "swing-4h"), null);
  assert.equal(await journeyFor("l2", "intraday-15m"), null);
  const text = formatClosed(signal, null);
  assert.match(text, /\+2\.00R/);
  assert.doesNotMatch(text, /Saldo/);
});
