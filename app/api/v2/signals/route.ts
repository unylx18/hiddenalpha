import { createClient } from "@/lib/supabase/server";
import { ENGINES, LIVE_ENGINES, feedStats, toFeedSignal, type SignalRow } from "@/lib/trading/v2/signal-feed";

import { collectHistory } from "@/lib/trading/v2/history-pages";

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
  const params = new URL(request.url).searchParams;
  const limit = Math.min(Math.max(Number(params.get("limit") ?? 150) || 150, 1), 300);
  // Default: every live category together. ?engine=<id> narrows to one (also the retired archive).
  const wanted = params.get("engine");
  const engine = wanted && wanted in ENGINES ? wanted : "live";
  const wantedEngines: string[] = engine === "live" ? [...LIVE_ENGINES] : [engine];
  const id = params.get("id");
  const db = await createClient();
  const select = () => db.from("ha_signals")
    .select("id,symbol,timeframe,side,entry,stop,take_profit,take_profit_2,leverage,confidence,status,signal_at,filled_at,closed_at,exit_price,result_r,result_pct,ambiguous,source,valid_until,engine,exit_level,exit_reason,current_stop,stop_phase,stop_updated_at,partial_price,partial_fraction,cancel_reason,reasons")
    .eq("source", "live");
  let history: ReturnType<typeof toFeedSignal>[];
  try {
    if (id && /^[0-9a-f-]{36}$/i.test(id)) {
      const { data, error } = await select().eq("id", id);
      if (error) throw error;
      history = (data as SignalRow[]).map(toFeedSignal);
    } else {
      const rows = await collectHistory<SignalRow>(async (after, size) => {
        let query = select().in("engine", wantedEngines).order("id").limit(size);
        if (after !== null) query = query.gt("id", after);
        const { data, error } = await query;
        if (error) throw error;
        return data as SignalRow[];
      });
      history = rows.map(toFeedSignal).sort((a, b) =>
        Date.parse(b.signalAt) - Date.parse(a.signalAt) || a.id.localeCompare(b.id));
    }
  } catch {
    return Response.json({ success: false, error: "Complete signal history unavailable." }, { status: 502 });
  }
  const items = history.slice(0, limit);
  // Follower counts for every listed signal, plus which ones this user follows.
  const recentIds = new Set(items.map(s => s.id));
  const followedItems = history.filter(s => recentIds.has(s.id) || s.status === "PENDING" || s.status === "OPEN");
  const ids = followedItems.map(s => s.id);
  if (ids.length) {
    const [{ data: counts }, { data: mine }] = await Promise.all([
      db.rpc("ha_signal_follow_counts", { p_ids: ids }),
      db.from("signal_follows").select("signal_id").in("signal_id", ids),
    ]);
    const byId = new Map(((counts ?? []) as { signal_id: string; followers: number }[]).map(c => [c.signal_id, Number(c.followers)]));
    const own = new Set(((mine ?? []) as { signal_id: string }[]).map(m => m.signal_id));
    for (const s of followedItems) { s.followers = byId.get(s.id) ?? 0; s.following = own.has(s.id); }
  }
  const { data: engines } = await db.rpc("ha_public_engine_stats");
  return Response.json({ success: true, engine, engines: engines ?? [], items, history, stats: feedStats(history), fetchedAt: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } });
}
