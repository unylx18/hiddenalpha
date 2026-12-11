"use client";
/**
 * Account-backed journal (11 Dec 2026). The account table ha_journal_trades is the source of truth; the browser keeps a
 * copy under JOURNAL_STORAGE_KEY so the dashboard, portfolio and discipline panels keep reading it synchronously.
 * Trades that exist only in this browser (from before the move) are uploaded once, never deleted.
 */
import { createClient } from "@/lib/supabase/client";
import { JOURNAL_STORAGE_KEY, decodeJournalStorage, validateClosedTrade, type ClosedTrade } from "./journal";

export const JOURNAL_UPDATE_EVENT = "hiddenalpha:v2:journal-updated";

type Row = {
  id: string; symbol: string; direction: "LONG" | "SHORT"; quantity: number | string; entry: number | string; exit: number | string;
  fees_usd: number | string; opened_at: string; closed_at: string; risk_usd: number | string | null; notes: string;
};
const COLUMNS = "id,symbol,direction,quantity,entry,exit,fees_usd,opened_at,closed_at,risk_usd,notes";

const fromRow = (r: Row): ClosedTrade => validateClosedTrade({
  id: r.id, symbol: r.symbol, direction: r.direction, quantity: Number(r.quantity), entry: Number(r.entry), exit: Number(r.exit),
  feesUsd: Number(r.fees_usd), openedAt: r.opened_at, closedAt: r.closed_at, riskUsd: r.risk_usd === null ? null : Number(r.risk_usd), notes: r.notes,
});
const toRow = (t: ClosedTrade) => ({
  id: t.id, symbol: t.symbol, direction: t.direction, quantity: t.quantity, entry: t.entry, exit: t.exit, fees_usd: t.feesUsd,
  opened_at: t.openedAt, closed_at: t.closedAt, risk_usd: t.riskUsd, notes: t.notes, updated_at: new Date().toISOString(),
});

function readLocal(): ClosedTrade[] {
  try { return decodeJournalStorage(window.localStorage.getItem(JOURNAL_STORAGE_KEY) ?? "[]"); } catch { return []; }
}
function writeLocal(trades: ClosedTrade[]) {
  window.localStorage.setItem(JOURNAL_STORAGE_KEY, JSON.stringify(trades));
  window.dispatchEvent(new Event(JOURNAL_UPDATE_EVENT));
}

/** Pull the account journal, upload browser-only trades, and refresh the browser copy. Returns the merged list. */
export async function syncJournal(): Promise<ClosedTrade[]> {
  const db = createClient();
  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("ha_journal_trades").select(COLUMNS).order("closed_at").range(from, from + 999);
    if (error) throw error;
    rows.push(...(data as Row[]));
    if (!data || data.length < 1000) break;
  }
  const server = rows.flatMap(r => { try { return [fromRow(r)]; } catch { return []; } });
  const known = new Set(server.map(t => t.id));
  const localOnly = readLocal().filter(t => !known.has(t.id));
  if (localOnly.length) {
    const { error } = await db.from("ha_journal_trades").upsert(localOnly.map(toRow), { onConflict: "user_id,id" });
    if (error) throw error;
  }
  const merged = [...server, ...localOnly];
  writeLocal(merged);
  return merged;
}

/** Save the change from `before` to `after` to the account, then to the browser copy. */
export async function saveJournal(before: readonly ClosedTrade[], after: ClosedTrade[]) {
  const db = createClient();
  const prev = new Map(before.map(t => [t.id, JSON.stringify(t)]));
  const keep = new Set(after.map(t => t.id));
  const changed = after.filter(t => prev.get(t.id) !== JSON.stringify(t));
  const removed = before.filter(t => !keep.has(t.id)).map(t => t.id);
  for (let i = 0; i < changed.length; i += 500) {
    const { error } = await db.from("ha_journal_trades").upsert(changed.slice(i, i + 500).map(toRow), { onConflict: "user_id,id" });
    if (error) throw error;
  }
  if (removed.length) {
    const { error } = await db.from("ha_journal_trades").delete().in("id", removed);
    if (error) throw error;
  }
  writeLocal(after);
}

/** Add every finished Hidden Alpha signal (Crypto and Gold journeys) to the account journal. Returns how many were new. */
export async function importSignalHistory(): Promise<number> {
  const { data, error } = await createClient().rpc("ha_journal_import_signals");
  if (error) throw error;
  await syncJournal();
  return Number(data ?? 0);
}

/** Add the 6-month simulation to the account journal, marked "sim-" / SIMULASI. Returns how many were new. */
export async function importSimulation(): Promise<number> {
  const { data, error } = await createClient().rpc("ha_journal_import_simulation");
  if (error) throw error;
  await syncJournal();
  return Number(data ?? 0);
}
