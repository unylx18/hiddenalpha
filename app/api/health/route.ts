import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Uptime check for monitors (UptimeRobot, Better Stack, ...): 200 when the
 * database answers and the signal scanner ran in the last 20 minutes.
 */
export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return Response.json({ ok: false, database: "not_configured" }, { status: 503 });
  const started = Date.now();
  const { data, error } = await createClient(url, key, { auth: { persistSession: false } }).rpc("ha_scanner_health");
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row) return Response.json({ ok: false, database: "error" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  const lastScan = row.last_scan_at ? Date.parse(row.last_scan_at) : 0;
  const scannerFresh = Date.now() - lastScan < 20 * 60_000;
  return Response.json({
    ok: scannerFresh,
    database: "ok",
    dbLatencyMs: Date.now() - started,
    scanner: { lastScanAt: row.last_scan_at, lastHttpStatus: row.last_scan_status, lastSignalAt: row.last_signal_at, openSignals: Number(row.open_signals ?? 0), fresh: scannerFresh },
  }, { status: scannerFresh ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
