import assert from "node:assert/strict";
import test from "node:test";
import { telegramLinks } from "../lib/telegram/links.ts";

test("every telegram route carries the same code to the same bot", () => {
  const code = "a".repeat(24), l = telegramLinks("@SomeBot", code);
  assert.equal(l.app, `https://t.me/SomeBot?start=${code}`);
  assert.equal(decodeURIComponent(l.web.split("tgaddr=")[1]), `tg://resolve?domain=SomeBot&start=${code}`);
  assert.equal(l.command, `/start ${code}`);
});
