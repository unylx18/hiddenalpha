import test from "node:test";
import assert from "node:assert/strict";
import { isAccountPath, isAppPath, isGuestOnlyPath, isPaidApi, isProtectedApi, safeNext } from "../lib/auth/routes.ts";

test("app pages need a plan; account pages only a login", () => {
  for (const p of ["/radar", "/terminal", "/signals", "/risk", "/journal", "/portfolio", "/signals/x"]) assert.equal(isAppPath(p), true, p);
  for (const p of ["/", "/login", "/terms", "/billing", "/terminally", "/signalsx"]) assert.equal(isAppPath(p), false, p);
  for (const p of ["/onboarding", "/billing", "/reset-password", "/account", "/admin"]) assert.equal(isAccountPath(p), true, p);
  assert.equal(isGuestOnlyPath("/"), true);
  assert.equal(isGuestOnlyPath("/terms"), false);
});

test("product APIs are gated; webhook and cron are not", () => {
  assert.equal(isProtectedApi("/api/v2/signals"), true);
  assert.equal(isPaidApi("/api/v2/analysis"), true);
  assert.equal(isPaidApi("/api/v2/forex/quote"), true);
  assert.equal(isPaidApi("/api/v2/market/radar"), false);
  assert.equal(isPaidApi("/api/v2/signals"), false);
  assert.equal(isProtectedApi("/api/trial/claim"), true);
  assert.equal(isProtectedApi("/api/billing/checkout"), true);
  assert.equal(isPaidApi("/api/billing/checkout"), false);
  assert.equal(isProtectedApi("/api/billing/xendit/webhook"), false);
  assert.equal(isProtectedApi("/api/cron/signals"), false);
  assert.equal(isProtectedApi("/api/v2x"), false);
});

test("post-login redirect stays on this site", () => {
  assert.equal(safeNext("/signals?tab=open"), "/signals?tab=open");
  assert.equal(safeNext(undefined), "/radar");
  assert.equal(safeNext("https://evil.example"), "/radar");
  assert.equal(safeNext("//evil.example"), "/radar");
  assert.equal(safeNext("/\\evil.example"), "/radar");
  assert.equal(safeNext("javascript:alert(1)"), "/radar");
});
