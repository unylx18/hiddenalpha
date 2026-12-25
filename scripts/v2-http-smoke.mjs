/**
 * Run after Next.js build. Starts the actual production server and checks the
 * public pages, the auth gate on app pages and APIs, and legacy redirects,
 * without signing in or calling external market APIs.
 * Stops the child on success or failure.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const port = Number(process.env.V2_SMOKE_PORT || 39321);
const base = "http://127.0.0.1:" + port;
const app = spawn(process.execPath, [
  "node_modules/next/dist/bin/next", "start", "-p", String(port),
], { env: process.env, stdio: "ignore" });
let cleanupStarted = false;
function cleanup() {
  if (cleanupStarted) return;
  cleanupStarted = true;
  app.kill("SIGTERM");
}
process.on("exit", cleanup);
process.on("SIGINT", () => { cleanup(); process.exit(130); });
process.on("SIGTERM", () => { cleanup(); process.exit(143); });
async function get(path, init = {}) {
  return fetch(base + path, {
    signal: AbortSignal.timeout(5_000),
    cache: "no-store",
    redirect: "manual",
    ...init,
  });
}
try {
  let ready = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    if (app.exitCode !== null) throw new Error("Built Next.js server exited unexpectedly");
    try {
      const response = await get("/");
      if (response.status === 200) { ready = true; break; }
    } catch { /* server may still be starting */ }
    await sleep(500);
  }
  assert.equal(ready, true, "Built Next.js server was not ready within 25s");

  for (const [path, marker] of [
    ["/", "Trade dengan rencana"],
    ["/login", "Selamat datang kembali"],
    ["/signup", "Daftar Hidden Alpha, gratis"],
    ["/signup?kode=ALPHA3", "ALPHA3"],
    ["/signup?ref=ABCD234", "3 hari"],
    ["/track-record", "Track record"],
    ["/terms", "Syarat Layanan"],
    ["/privacy", "Kebijakan Privasi"],
    ["/risk-disclosure", "Pengungkapan Risiko"],
    ["/robots.txt", "Sitemap"],
    ["/sitemap.xml", "track-record"],
  ]) {
    const response = await get(path);
    assert.equal(response.status, 200, path + " returned HTTP " + response.status);
    assert.match(await response.text(), new RegExp(marker, "i"));
    console.log("PASS public page", path);
  }

  for (const path of ["/radar", "/terminal", "/signals", "/risk", "/journal", "/portfolio", "/billing", "/onboarding", "/account", "/guide", "/guide/news"]) {
    const response = await get(path);
    assert.ok([302, 303, 307].includes(response.status), path + " returned HTTP " + response.status);
    assert.equal(response.headers.get("location"), "/login?next=" + encodeURIComponent(path), path + " redirect target");
    console.log("PASS guest is sent to login from", path);
  }

  for (const [path, init] of [
    ["/api/v2/signals", {}],
    ["/api/v2/signals?history=model", {}],
    ["/api/v2/analysis?symbol=BTCUSDT&timeframe=1h", {}],
    ["/api/billing/checkout", { method: "POST", body: "{}" }],
  ]) {
    const response = await get(path, init);
    assert.equal(response.status, 401, path + " returned HTTP " + response.status);
    console.log("PASS guest API call rejected", path);
  }

  const notFound = await get("/halaman-yang-tidak-ada");
  assert.equal(notFound.status, 404);
  assert.match(await notFound.text(), /Halaman tidak ditemukan/);
  console.log("PASS branded 404 page");

  const headersCheck = await get("/");
  assert.equal(headersCheck.headers.get("x-frame-options"), "DENY");
  assert.equal(headersCheck.headers.get("x-content-type-options"), "nosniff");
  console.log("PASS security headers");

  const webhook = await get("/api/billing/xendit/webhook", { method: "POST", body: "{}", headers: { "x-callback-token": "wrong" } });
  assert.equal(webhook.status, 401, "webhook without a valid token returned " + webhook.status);
  console.log("PASS payment webhook rejects a bad callback token");

  for (const [from, to, ok] of [
    ["/v2", "/terminal", [301, 308]],
    ["/scanner", "/radar", [301, 308]],
    ["/track-record/simulasi", "/track-record", [307, 308]],
  ]) {
    const response = await get(from);
    assert.ok(ok.includes(response.status), from + " returned HTTP " + response.status);
    const location = response.headers.get("location") ?? "";
    assert.ok(location === to || location.endsWith(to), from + " location " + location);
    console.log("PASS legacy redirect", from, "->", to);
  }
  console.log("Built-server HTTP smoke PASSED");
} finally {
  cleanup();
  await sleep(400);
  if (app.exitCode === null) app.kill("SIGKILL");
}
