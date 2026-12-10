import { createClient } from "@supabase/supabase-js";
import type { ClosedSignal } from "./track-record";

/**
 * Backtest (simulation) rows from public.ha_sim_signals: the live engines replayed
 * on the 6 months of candles before each market went live. Never mixed with
 * live results; every screen that shows them labels them as a simulation.
 */
export const SIM_WINDOW = {
  crypto: { from: "2026-06-03", to: "2026-12-03" },
  gold: { from: "2026-06-09", to: "2026-12-09" },
} as const;

function anonClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}

const COLS = "id,symbol,timeframe,side,entry,stop,take_profit,leverage,status,signal_at,filled_at,closed_at,exit_price,result_r,result_pct,engine,exit_reason";

/** Closed simulated signals (WIN, LOSS, TIMEOUT), newest close first. null when the database is unreachable. */
export async function getSimSignals(engines?: readonly string[]): Promise<ClosedSignal[] | null> {
  const db = anonClient();
  if (!db) return null;
  try {
    const out: ClosedSignal[] = [];
    for (let from = 0; from < 50_000; from += 1000) {
      let query = db.from("ha_sim_signals").select(COLS).in("status", ["WIN", "LOSS", "TIMEOUT"]);
      if (engines?.length) query = query.in("engine", [...engines]);
      const { data, error } = await query.order("closed_at", { ascending: false }).order("id").range(from, from + 999).abortSignal(AbortSignal.timeout(3000));
      if (error) throw error;
      out.push(...((data ?? []) as unknown as ClosedSignal[]).map(r => ({ ...r, take_profit_2: null })));
      if (!data || data.length < 1000) break;
    }
    return out;
  } catch { return null; }
}
