import { createClient } from "@supabase/supabase-js";

export { MIN_SIGNALS_FOR_STATS, summarize } from "./track-record-stats";

export type TrackRecord = { closed: number; wins: number; losses: number; net_r: number; since: string | null; active: number };
export type ClosedSignal = {
  id: string; symbol: string; timeframe: string; side: "LONG" | "SHORT"; entry: number; stop: number;
  take_profit: number | null; take_profit_2: number | null; leverage: number | null; status: "WIN" | "LOSS" | "TIMEOUT";
  signal_at: string; closed_at: string | null; exit_price: number | null; result_r: number | null;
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

export async function getClosedSignals(limit = 200): Promise<ClosedSignal[] | null> {
  const db = anonClient();
  if (!db) return null;
  try {
    const { data, error } = await db.rpc("ha_public_closed_signals", { p_limit: limit });
    return error || !Array.isArray(data) ? null : data as ClosedSignal[];
  } catch { return null; }
}
