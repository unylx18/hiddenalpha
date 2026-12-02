import { createClient } from "@supabase/supabase-js";
import { feedStats, toFeedSignal, type SignalRow } from "@/lib/trading/v2/signal-feed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Public read of the signal feed (RLS allows select only). */
export async function GET(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return Response.json({ success: false, error: "Signal database is not configured." }, { status: 503 });
  }
  const limit = Math.min(Math.max(Number(new URL(request.url).searchParams.get("limit") ?? 100) || 100, 1), 200);
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.from("ha_signals")
    .select("id,symbol,timeframe,side,entry,stop,take_profit,take_profit_2,leverage,confidence,status,signal_at,filled_at,closed_at,exit_price,result_r,result_pct,ambiguous,source")
    .order("signal_at", { ascending: false })
    .limit(limit);
  if (error) {
    return Response.json({ success: false, error: "Signal feed unavailable." }, { status: 502 });
  }
  const items = (data as SignalRow[]).map(toFeedSignal);
  return Response.json({ success: true, items, stats: feedStats(items), fetchedAt: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } });
}
