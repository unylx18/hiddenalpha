import assert from "node:assert/strict";
import test from "node:test";

globalThis.Deno = { env: { get: () => "" }, serve() {} };
const { formatClosed } = await import("../supabase/functions/telegram-bot/index.ts");
const s = { id: "a", symbol: "BTCUSDT", side: "LONG", engine: "swing-4h", timeframe: "4h", entry: 50000, exit_price: 48740, exit_reason: "stop",
  result_r: -1.0078, result_pct: -2.52, signal_at: "2026-12-25T12:00:00Z", closed_at: "2026-12-26T03:56:00Z" };

test("a closed message carries the signal result and no account balance", () => {
  const text = formatClosed(s);
  assert.match(text, /Stop loss/);
  assert.match(text, /-2\.52% \(-1\.01R\)/);
  assert.doesNotMatch(text, /Saldo|journey|\$|imulasi/);
  assert.match(formatClosed({ ...s, result_r: 1.5, result_pct: null }), /\+1\.50R/);
});
