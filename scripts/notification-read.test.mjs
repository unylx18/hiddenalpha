import test from "node:test";
import assert from "node:assert/strict";
import { isUnreadSignal, latestSeenSignal } from "../lib/trading/v2/notification-read.ts";
const old = { signalAt: "2026-12-08T10:00:00Z" };
const recent = { signalAt: "2026-12-08T11:00:00Z" };
const fresh = { signalAt: "2026-12-08T12:00:00Z" };
test("opening a notification list clears loaded unread badges but not new arrivals", () => {
  assert.equal(isUnreadSignal(old, ""), true);
  const seen = latestSeenSignal("", [old, recent]);
  assert.equal(isUnreadSignal(old, seen), false);
  assert.equal(isUnreadSignal(recent, seen), false);
  assert.equal(isUnreadSignal(fresh, seen), true);
  assert.equal(latestSeenSignal(seen, [old]), seen);
});
test("empty or invalid feed does not advance the watermark", () => {
  assert.equal(latestSeenSignal("", []), "");
  assert.equal(latestSeenSignal("", [{ signalAt: "bad" }]), "");
  assert.equal(isUnreadSignal({ signalAt: "bad" }, ""), false);
});
