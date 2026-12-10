import { createClient } from "@supabase/supabase-js";
import { collectHistory } from "./trading/v2/history-pages";

export { MIN_SIGNALS_FOR_STATS, summarize } from "./track-record-stats";

export type TrackRecord = { closed: number; wins: number; losses: number; net_r: number; since: string | null; active: number };
export type ClosedSignal = {
  id: string; symbol: string; timeframe: string; side: "LONG" | "SHORT"; entry: number; stop: number;
  take_profit: number | null; take_profit_2: number | null; leverage: number | null; status: "WIN" | "LOSS" | "TIMEOUT";
  signal_at: string; filled_at: string | null; closed_at: string | null; exit_price: number | null; result_r: number | null;
  result_pct?: number | null; engine?: string; exit_reason?: string | null;
};

function anonClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}

export async function getTrackRecord(): Promise<TrackRecord | null> {
  const db = anonClient();
  if (!db) return null;
  try {
    const { data, error } = await db.rpc("ha_public_track_record");
    if (error || !data) return null;
    const row = (Array.isArray(data) ? data[0] : data) as TrackRecord | undefined;
    return row ? { ...row, closed: Number(row.closed), wins: Number(row.wins), losses: Number(row.losses), net_r: Number(row.net_r), active: Number(row.active) } : null;
  } catch { return null; }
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
