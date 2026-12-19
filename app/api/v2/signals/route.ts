import { createClient } from "@/lib/supabase/server";
import { ENGINES, LIVE_ENGINES, feedStats, toFeedSignal, type SignalRow, type SignalTeaser, type TierStat, type TopWin } from "@/lib/trading/v2/signal-feed";
import { signalTier } from "@/lib/billing/tiers";

import { collectHistory } from "@/lib/trading/v2/history-pages";
import { getStrategyClosedHistory, getStrategyReplay } from "@/lib/trading/v2/strategy-history";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Signal feed for every signed-in account. Row-level security decides which
 * live signals are readable (VIP: Intraday, VVIP: all). Finished results from
 * the public track record are merged in for everyone, and signals the viewer
 * cannot open come back as `teasers` (time and tier only).
 */
export async function GET(request: Request) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return Response.json({ success: false, error: "Signal database is not configured." }, { status: 503 });
  }
  const params = new URL(request.url).searchParams;
  // The Signals screen loads this separately from the live poller. Replays must not
  // enter live alerts, follower counts, tier stats, or execution workflows.
  if (params.get("history") === "model") {
    const snapshot = await getStrategyClosedHistory();
    if (snapshot === null) return Response.json({ success: false, error: "Complete model history unavailable." }, { status: 503 });
    return Response.json({ success: true, ...snapshot }, { headers: { "Cache-Control": "private, no-store" } });
  }
  if (params.get("history") === "backtest") {
    const history = await getStrategyReplay();
    if (history === null) return Response.json({ success: false, error: "Backtest history unavailable." }, { status: 503 });
    return Response.json({ success: true, history }, { headers: { "Cache-Control": "private, no-store" } });
  }
  const limit = Math.min(Math.max(Number(params.get("limit") ?? 150) || 150, 1), 300);
  // Default: every live category together. ?engine=<id> narrows to one (also the retired archive).
  const wanted = params.get("engine");
  const engine = wanted && wanted in ENGINES ? wanted : "live";
  const wantedEngines: string[] = engine === "live" ? [...LIVE_ENGINES] : [engine];
  const id = params.get("id");
  const db = await createClient();
  const select = () => db.from("ha_signals")
    .select("id,symbol,timeframe,side,entry,stop,take_profit,take_profit_2,leverage,confidence,status,signal_at,filled_at,closed_at,exit_price,result_r,result_pct,ambiguous,source,valid_until,engine,exit_level,exit_reason,current_stop,stop_phase,stop_updated_at,partial_price,partial_fraction,partial_at,events,cancel_reason,reasons,tier")
    .eq("source", "live");
  let history: ReturnType<typeof toFeedSignal>[];
  try {
    if (id && /^[0-9a-f-]{36}$/i.test(id)) {
      const { data, error } = await select().eq("id", id);
      if (error) throw error;
      history = (data as SignalRow[]).map(toFeedSignal);
      if (!history.length) {
        // A finished signal from a tier the viewer does not have: its result is public.
        const { data: closed } = await db.rpc("ha_public_closed_signals_tier", { p_limit: 500 });
        const hit = ((closed ?? []) as Partial<SignalRow>[]).find(r => r.id === id);
        if (hit) history = [toFeedSignal({ confidence: 0, filled_at: null, ambiguous: false, source: "live", reasons: [], ...hit } as SignalRow)];
      }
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
    if (!id) {
      // Finished results are public (track record): show them even when the live rows are locked.
      const { data: closed } = await db.rpc("ha_public_closed_signals_tier", { p_limit: 500 });
      const have = new Set(history.map(s => s.id));
      const extra = ((closed ?? []) as Partial<SignalRow>[])
        .filter(r => r.id && !have.has(r.id) && wantedEngines.includes(r.engine ?? ""))
        .map(r => toFeedSignal({ confidence: 0, filled_at: null, ambiguous: false, source: "live", reasons: [], ...r } as SignalRow));
      if (extra.length) history = [...history, ...extra].sort((a, b) =>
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
  const [{ data: engines }, teaserRes, winsRes, tierRes] = await Promise.all([
    db.rpc("ha_public_engine_stats"),
    db.rpc("ha_signal_teasers", { p_limit: 40 }),
    db.rpc("ha_public_top_wins", { p_days: 30, p_limit: 6 }),
    db.rpc("ha_public_tier_stats"),
  ]);
  const teasers: SignalTeaser[] = ((teaserRes.data ?? []) as { id: string; tier: string; engine: string; timeframe: string; signal_at: string; status: string; symbol?: string; side?: string; rr?: number | string | null }[])
    .map(r => ({
      id: r.id,
      tier: r.tier === "vip" ? "vip" : r.tier === "vvip" ? "vvip" : signalTier(r.engine),
      engine: r.engine,
      timeframe: r.timeframe,
      signalAt: r.signal_at,
      status: r.status as SignalTeaser["status"],
      symbol: typeof r.symbol === "string" ? r.symbol : "",
      side: r.side === "SHORT" ? "SHORT" : "LONG",
      rr: r.rr == null || r.rr === "" || !Number.isFinite(Number(r.rr)) ? null : Number(r.rr),
    }));
  const topWins: TopWin[] = ((winsRes.data ?? []) as Record<string, unknown>[]).map(r => ({
    id: String(r.id), symbol: String(r.symbol), timeframe: String(r.timeframe), side: r.side as TopWin["side"], engine: String(r.engine),
    tier: r.tier === "vip" || r.tier === "vvip" ? r.tier : signalTier(String(r.engine)), signalAt: String(r.signal_at), closedAt: String(r.closed_at),
    resultR: Number(r.result_r), resultPct: r.result_pct === null ? null : Number(r.result_pct),
  }));
  const tierStats: TierStat[] = ((tierRes.data ?? []) as Record<string, unknown>[]).map(r => ({
    tier: r.tier === "vvip" ? "vvip" : "vip", closed: Number(r.closed), wins: Number(r.wins), netR: Number(r.net_r), openNow: Number(r.open_now),
  }));
  return Response.json({ success: true, engine, engines: engines ?? [], items, history, stats: feedStats(history), teasers, topWins, tierStats, fetchedAt: new Date().toISOString() },
    { headers: { "Cache-Control": "no-store" } });
}
