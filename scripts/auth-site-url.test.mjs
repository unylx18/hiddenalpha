import assert from "node:assert/strict";
import test from "node:test";
import { authCallbackUrl, authRedirectOrigin } from "../lib/auth/site-url.ts";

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
