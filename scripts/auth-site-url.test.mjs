import assert from "node:assert/strict";
import test from "node:test";
import { authCallbackUrl, authRedirectOrigin, movedToNewDomain } from "../lib/auth/site-url.ts";

test("local signup stays on localhost", () => {
  assert.equal(authRedirectOrigin("http://localhost:3000", "http://localhost:3000"), "http://localhost:3000");
  assert.equal(
    authCallbackUrl("http://localhost:3000", "/onboarding"),
    "http://localhost:3000/auth/callback?next=%2Fonboarding",
  );
});

test("a public page ignores a localhost site URL", () => {
  assert.equal(
    authRedirectOrigin("https://www.hiddenalpha.app", "http://localhost:3000"),
    "https://www.hiddenalpha.app",
  );
});

test("a configured https origin wins on the public site", () => {
  assert.equal(
    authRedirectOrigin("https://www.hiddenalpha.app", "https://www.hiddenalpha.app/"),
    "https://www.hiddenalpha.app",
  );
});

test("an empty origin falls back to production", () => {
  assert.equal(authRedirectOrigin("", "http://localhost:3000"), "https://www.hiddenalpha.app");
});

test("old address moves to the new domain, except for the Android WebView app and APIs", () => {
  const chrome = "Mozilla/5.0 (Linux; Android 15; K) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36";
  const webview = "Mozilla/5.0 (Linux; Android 15; 2311 Build/AP3A; wv) AppleWebKit/537.36 Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36";
  assert.equal(movedToNewDomain("hiddenalpha.vercel.app", "/signals", "?x=1", "GET", chrome), "https://www.hiddenalpha.app/signals?x=1");
  assert.equal(movedToNewDomain("hiddenalpha.vercel.app", "/signals", "", "GET", webview), null);
  assert.equal(movedToNewDomain("hiddenalpha.vercel.app", "/api/health", "", "GET", chrome), null);
  assert.equal(movedToNewDomain("www.hiddenalpha.app", "/signals", "", "GET", chrome), null);
});
