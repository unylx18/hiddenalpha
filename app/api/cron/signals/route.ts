import { NextRequest } from "next/server";
import { hasValidBearer } from "@/lib/security/bearer";
import { createAdminClient } from "@/lib/supabase/admin";
import { runSignalScan, type ActiveSignal, type SignalStore } from "@/lib/trading/v2/signal-scanner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Manual/backup trigger for the signal job. The primary scheduler is the
 * Supabase Edge Function `signals-scan` (pg_cron, every 5 minutes); both run
 * the same `runSignalScan` engine.
 */
async function run(request: NextRequest) {
  if (!hasValidBearer(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return Response.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  const db = createAdminClient();
  const store: SignalStore = {
    async listActive() {
      const { data, error } = await db.from("ha_signals")
        .select("id,symbol,timeframe,side,entry,stop,take_profit,signal_at,status")
        .in("status", ["PENDING", "OPEN"]).limit(100);
      if (error) throw new Error("Database unavailable.");
      return (data ?? []) as ActiveSignal[];
    },
    async update(id, patch) {
      const { error } = await db.from("ha_signals").update(patch).eq("id", id);
      if (error) throw new Error(error.message);
    },
    async insert(rows) {
      const { data, error } = await db.from("ha_signals")
        .upsert(rows, { onConflict: "symbol,timeframe,bar_time,source", ignoreDuplicates: true })
        .select("id");
      if (error) throw new Error(error.message);
      return data?.length ?? 0;
    },
  };
  try {
    const result = await runSignalScan(store);
    return Response.json({ success: true, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ success: false, error: "Database unavailable." }, { status: 502 });
  }
}

export const GET = run;
export const POST = run;
