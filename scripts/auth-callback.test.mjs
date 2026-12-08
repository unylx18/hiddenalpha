import test from "node:test";
import assert from "node:assert/strict";
import { destinationFor, loginErrorPath, planAuthCallback } from "../lib/auth/callback.ts";
import { completeAuthPlan } from "../lib/auth/session.ts";
import { googleAuthEnabled } from "../lib/auth/providers.ts";
import { authCallbackUrl } from "../lib/auth/site-url.ts";

test("callback URL is the public origin plus /auth/callback", () => {
  assert.equal(
    authCallbackUrl("https://hiddenalpha.vercel.app", "/onboarding", "http://localhost:3000"),
    "https://hiddenalpha.vercel.app/auth/callback?next=%2Fonboarding",
  );
  assert.equal(
    authCallbackUrl("http://localhost:3000", "/reset-password"),
    "http://localhost:3000/auth/callback?next=%2Freset-password",
  );
});

test("PKCE code keeps a safe next and ignores an off-site next", () => {
  assert.deepEqual(
    planAuthCallback({ code: "abc", next: "/signals?tab=open" }),
    { kind: "exchange", code: "abc", next: "/signals?tab=open" },
  );
  assert.equal(planAuthCallback({ code: "abc", next: "https://evil.example" }).next, "/onboarding");
  assert.equal(destinationFor(null, "/radar"), "/radar");
});

test("token_hash verifies known email types and recovery lands on reset", () => {
  assert.deepEqual(
    planAuthCallback({ tokenHash: "hash", type: "signup", next: "/onboarding" }),
    { kind: "verify", tokenHash: "hash", otpType: "signup", next: "/onboarding" },
  );
  assert.equal(planAuthCallback({ tokenHash: "hash", type: "recovery", next: "/billing" }).next, "/reset-password");
  assert.equal(planAuthCallback({ tokenHash: "hash", type: "magiclink" }).next, "/radar");
  assert.deepEqual(planAuthCallback({ tokenHash: "hash", type: "sms" }), { kind: "fail", reason: "link" });
  assert.deepEqual(planAuthCallback({}), { kind: "fail", reason: "link" });
});

test("oauth errors go back to login and keep a same-site next", () => {
  assert.deepEqual(
    planAuthCallback({ error: "access_denied", errorDescription: "nope", code: "abc", next: "/onboarding" }),
    { kind: "fail", reason: "oauth" },
  );
  assert.equal(loginErrorPath("oauth", "/onboarding"), "/login?error=oauth&next=%2Fonboarding");
  assert.equal(loginErrorPath("link", "//evil.example"), "/login?error=link");
  assert.equal(loginErrorPath("link", null), "/login?error=link");
});

test("completeAuthPlan exchanges a code, verifies a hash, then ensures the trial", async () => {
  const calls = [];
  const supabase = {
    auth: {
      exchangeCodeForSession: async (code) => { calls.push(["code", code]); return { error: null }; },
      verifyOtp: async (args) => { calls.push(["otp", args.type, args.token_hash]); return { error: null }; },
    },
    rpc: async (fn) => { calls.push(["rpc", fn]); return { error: null }; },
  };
  const exchanged = await completeAuthPlan(supabase, { kind: "exchange", code: "c1", next: "/onboarding" });
  assert.deepEqual(exchanged, { ok: true, next: "/onboarding" });
  const verified = await completeAuthPlan(supabase, { kind: "verify", tokenHash: "h", otpType: "email", next: "/radar" });
  assert.deepEqual(verified, { ok: true, next: "/radar" });
  assert.deepEqual(calls, [["code", "c1"], ["rpc", "ha_ensure_trial"], ["otp", "email", "h"], ["rpc", "ha_ensure_trial"]]);

  const denied = await completeAuthPlan(supabase, { kind: "fail", reason: "oauth" });
  assert.deepEqual(denied, { ok: false, reason: "oauth" });
  supabase.auth.verifyOtp = async () => ({ error: { message: "expired" } });
  const expired = await completeAuthPlan(supabase, { kind: "verify", tokenHash: "h", otpType: "signup", next: "/onboarding" });
  assert.deepEqual(expired, { ok: false, reason: "link" });
});

test("google stays hidden until the flag is explicitly on", () => {
  assert.equal(googleAuthEnabled(undefined), false);
  assert.equal(googleAuthEnabled(""), false);
  assert.equal(googleAuthEnabled("false"), false);
  assert.equal(googleAuthEnabled("true"), true);
  assert.equal(googleAuthEnabled(" 1 "), true);
});
