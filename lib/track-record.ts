import { createClient } from "@supabase/supabase-js";
import { collectHistory } from "./trading/v2/history-pages";

export { MIN_SIGNALS_FOR_STATS, summarize } from "./track-record-stats";

export type ClosedSignal = {
  id: string; symbol: string; timeframe: string; side: "LONG" | "SHORT"; entry: number; stop: number;
  take_profit: number | null; take_profit_2: number | null; leverage: number | null; status: "WIN" | "LOSS" | "TIMEOUT";
  signal_at: string; filled_at: string | null; closed_at: string | null; exit_price: number | null; result_r: number | null;
  result_pct?: number | null; engine?: string; exit_reason?: string | null;
  /** Set on reconstructed rows: calculated afterwards on old candles, never sent to a member. */
  origin?: "backtest";
};

function anonClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}

/** Open and pending counts per engine, from the public engine stats RPC. null when unreachable. */
export async function getEngineOpenCounts(): Promise<Record<string, number> | null> {
  const db = anonClient();
  if (!db) return null;
  try {
    const { data, error } = await db.rpc("ha_public_engine_stats").abortSignal(AbortSignal.timeout(3000));
    if (error || !Array.isArray(data)) return null;
    const out: Record<string, number> = {};
    for (const row of data as { engine?: string; open_now?: number | string }[]) {
      if (row.engine) out[row.engine] = Number(row.open_now ?? 0);
    }
    return out;
  } catch { return null; }
}

export function openOnEngines(counts: Record<string, number> | null, engines: readonly string[]): number | null {
  if (!counts) return null;
  return engines.reduce((sum, engine) => sum + (counts[engine] ?? 0), 0);
}

export async function getClosedSignals(): Promise<ClosedSignal[] | null> {
  const db = anonClient();
  if (!db) return null;
  try {
    const rows = await collectHistory<ClosedSignal>(async (after, size) => {
      const { data, error } = await db.rpc("ha_public_closed_history_page", { p_after: after, p_limit: size }).abortSignal(AbortSignal.timeout(3000));
      if (error || !Array.isArray(data)) throw error ?? new Error("Closed history unavailable");
      return data as ClosedSignal[];
    });
    return rows.sort((a, b) => (Date.parse(b.closed_at ?? "") || 0) - (Date.parse(a.closed_at ?? "") || 0) || a.id.localeCompare(b.id));
  } catch { return null; }
}
