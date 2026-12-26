import assert from "node:assert/strict";
import test from "node:test";

globalThis.Deno = { env: { get: () => "" }, serve() {} };
const { channelsOf, closedKind, compose, composeBatch, sizeTable, sizeText, statusText } = await import("../supabase/functions/telegram-bot/index.ts");
const s = { id: "a".repeat(8) + "-1111-2222-3333-" + "b".repeat(12), symbol: "BTCUSDT", side: "LONG", engine: "swing-4h", tier: "vip", timeframe: "4h", source: "live", status: "LOSS",
  entry: 50000, stop: 48750, take_profit: null, current_stop: 48750, partial_price: null, partial_fraction: null, exit_price: 48740, exit_reason: "stop", cancel_reason: null,
  result_r: -1.0078, result_pct: -2.52, signal_at: "2026-12-25T12:00:00Z", filled_at: "2026-12-25T12:00:00Z", closed_at: "2026-12-26T03:56:00Z", valid_until: "2026-12-26T00:00:00Z" };
const KINDS = ["new", "open", "tp1", "be", "win", "loss", "flat", "expired"];

test("no message carries an account balance, and every caption and button fits Telegram", () => {
  for (const kind of KINDS) for (const tier of ["vip", "vvip"]) {
    const m = compose({ ...s, tier }, kind);
    assert.doesNotMatch(m.text, /saldo|journey|imulasi/i);
    assert.match(m.text, tier === "vvip" ? /VVIP/ : /⭐ VIP/);
    assert.ok(m.text.length < 1024);
    for (const b of m.buttons.flat()) assert.ok(b.url || new TextEncoder().encode(b.callback_data).length <= 64);
  }
});
test("results keep their real sign and reason", () => {
  assert.equal(closedKind(s), "loss");
  assert.match(compose(s, "loss").text, /STOP LOSS[\s\S]*-2\.52% · -1\.01R/);
  assert.equal(closedKind({ ...s, exit_reason: "trail", result_r: -0.4 }), "loss");
  assert.equal(closedKind({ ...s, exit_reason: "breakeven", result_r: 0.05 }), "flat");
  assert.equal(closedKind({ ...s, exit_reason: "target", result_r: 1.5 }), "win");
});
test("levels and popups", () => {
  assert.match(compose(s, "new").text, /51,875\.0/);
  const open = { ...s, status: "OPEN" };
  assert.match(statusText(open, 51250), /\+2\.50% \(\+1\.00R\)/);
  assert.match(statusText({ ...open, side: "SHORT", stop: 51250, current_stop: 51250 }, 51250), /-2\.50% \(-1\.00R\)/);
  assert.match(sizeText(open, 1000), /Posisi \$400 [\s\S]*rugi \$10/);
  for (const t of [statusText(open, 51250), sizeText(open, 10000)]) assert.ok(t.length <= 200);
  assert.equal(composeBatch([open, { ...open, symbol: "ETHUSDT" }]).buttons[0].length, 2);
});
test("VVIP signals never reach the VIP channel", () => {
  const c = { mode: "channel", channel_vip: "-1001", channel_vvip: "-1002" };
  assert.deepEqual(channelsOf(c, true), ["-1002"]);
  assert.deepEqual(channelsOf(c, false), ["-1001", "-1002"]);
  assert.deepEqual(channelsOf({ mode: "channel", channel_vip: "-1001" }, true), []);
});
test("the shared size popup fits", () => {
  assert.match(sizeTable(s), /Modal \$1,000 → posisi \$400/);
  assert.ok(sizeTable({ ...s, symbol: "1000PEPEUSDT" }).length <= 200);
});
