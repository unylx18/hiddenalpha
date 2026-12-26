import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getUniverse } from "@/lib/market-data/bybit-universe";
import { entryBalance, openPnl, type ValuedOpen } from "./open-pnl";
import { ACTIVE_MODEL_ENGINES, strategySnapshot } from "./strategy-account";
import { getStrategyClosedHistory } from "./strategy-history";
import { isGoldEngine } from "./signal-feed";

const TTL = 120_000;
let cache: { at: number; rows: ValuedOpen[] } | null = null;
let pending: Promise<ValuedOpen[]> | null = null;

type Row = { id: string; engine: string; symbol: string; side: "LONG" | "SHORT"; entry: number | string; stop: number | string;
  signal_at: string; filled_at: string | null; partial_price: number | string | null; partial_fraction: number | string | null };

async function load(): Promise<ValuedOpen[]> {
  const [open, closed, universe] = await Promise.all([
    createAdminClient().from("ha_signals")
      .select("id,engine,symbol,side,entry,stop,signal_at,filled_at,partial_price,partial_fraction")
      .eq("source", "live").eq("status", "OPEN").in("engine", ACTIVE_MODEL_ENGINES),
    getStrategyClosedHistory(),
    getUniverse(),
  ]);
  if (open.error || closed === null) throw new Error("Open signals unavailable");
  const { jc, jg } = strategySnapshot([], closed.closed, closed.replay);
  const prices = new Map(universe.rows.map(r => [r.symbol, r.price]));
  const num = (v: number | string | null) => v === null ? null : Number(v);
  return (open.data as Row[]).map(r => {
    const gold = isGoldEngine(r.engine);
    const signal = { status: "OPEN", side: r.side, entry: Number(r.entry), stop: Number(r.stop), signalAt: r.signal_at, filledAt: r.filled_at,
      partialPrice: num(r.partial_price), partialFraction: num(r.partial_fraction) };
    return { id: r.id, gold, pnl: openPnl(signal, prices.get(r.symbol), entryBalance(signal, gold ? jg : jc))?.total ?? null };
  });
}

/** Every running signal valued in the reference account. Server only: ids and values never leave as rows. */
export async function valuedOpenSignals(): Promise<ValuedOpen[] | null> {
  if (cache && Date.now() - cache.at < TTL) return cache.rows;
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  pending ??= load().finally(() => { pending = null; });
  try {
    const rows = await pending;
    cache = { at: Date.now(), rows };
    return rows;
  } catch {
    console.error("locked open signals failed");
    return null;
  }
}
