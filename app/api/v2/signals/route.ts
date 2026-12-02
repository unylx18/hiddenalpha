import { createClient } from "@/lib/supabase/server";
import { feedStats, toFeedSignal, type SignalRow } from "@/lib/trading/v2/signal-feed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Signal feed for signed-in subscribers. The proxy rejects guests (401) and
 * expired accounts (402); row-level security enforces the same rule in the DB.
 */
export async function GET(request: Request) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return Response.json({ success: false, error: "Signal database is not configured." }, { status: 503 });
  }
  const limit = Math.min(Math.max(Number(new URL(request.url).searchParams.get("limit") ?? 100) || 100, 1), 200);
  const db = await createClient();
  const { data, error } = await db.from("ha_signals")
    .select("id,symbol,timeframe,side,entry,stop,take_profit,take_profit_2,leverage,confidence,status,signal_at,filled_at,closed_at,exit_price,result_r,result_pct,ambiguous,source,valid_until")
    .order("signal_at", { ascending: false })
    .limit(limit);
  if (error) {
    return Response.json({ success: false, error: "Signal feed unavailable." }, { status: 502 });
  }
  const items = (data as SignalRow[]).map(toFeedSignal);
  return Response.json({ success: true, items, stats: feedStats(items), fetchedAt: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } });
}
