import assert from "node:assert/strict";
import test from "node:test";
import { telegramAlertsEnabled } from "../lib/telegram/enabled.ts";

test("an empty bot username keeps the connect button hidden", () => {
  assert.equal(telegramAlertsEnabled(""), false);
  assert.equal(telegramAlertsEnabled("   "), false);
  assert.equal(telegramAlertsEnabled(undefined), false);
});

test("a username turns the connect button on", () => {
  assert.equal(telegramAlertsEnabled("HiddenAlphaBot"), true);
});
