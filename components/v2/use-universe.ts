"use client";

import { useEffect, useState } from "react";
import type { MarketPulse, RadarRow } from "@/lib/trading/v2/market-pulse";

/**
 * Shared client cache of every Bybit USDT perpetual (from /api/v2/market/radar).
 * One request serves the Terminal search and the Radar; Radar polls, search does not.
 */
type Snapshot = { rows: RadarRow[]; pulse: MarketPulse | null; fetchedAt: string | null; stale: boolean; error: string };
let snapshot: Snapshot = { rows: [], pulse: null, fetchedAt: null, stale: false, error: "" };
let inflight: Promise<void> | null = null;
let lastFetch = 0;
const listeners = new Set<() => void>();

async function refresh(force = false) {
  if (inflight) return inflight;
  if (!force && Date.now() - lastFetch < 15_000 && snapshot.rows.length) return;
  inflight = (async () => {
    try {
      const res = await fetch("/api/v2/market/radar", { cache: "no-store", signal: AbortSignal.timeout(15_000) });
      const j = await res.json() as { success: boolean; rows?: RadarRow[]; pulse?: MarketPulse; fetchedAt?: string; stale?: boolean; error?: string };
      if (!res.ok || !j.success || !Array.isArray(j.rows)) throw new Error(j.error || "Data pasar tidak tersedia");
      snapshot = { rows: j.rows, pulse: j.pulse ?? null, fetchedAt: j.fetchedAt ?? null, stale: Boolean(j.stale), error: "" };
      lastFetch = Date.now();
    } catch {
      snapshot = { ...snapshot, stale: snapshot.rows.length > 0, error: "Data pasar sedang tidak tersedia. Coba lagi." };
    } finally {
      inflight = null;
      listeners.forEach(l => l());
    }
  })();
  return inflight;
}

/** `active` starts loading (e.g. when the search box opens). `pollMs` keeps it fresh while mounted. */
export function useUniverse(active = true, pollMs = 0) {
  const [, setTick] = useState(0);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const l = () => { setTick(t => t + 1); setLoading(false); };
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, []);
  useEffect(() => {
    if (!active) return;
    // Mark loading only when there is nothing to show yet; refresh() notifies listeners when done.
    const t0 = window.setTimeout(() => { if (!snapshot.rows.length) setLoading(true); void refresh(); }, 0);
    if (!pollMs) return () => window.clearTimeout(t0);
    const id = window.setInterval(() => { if (document.visibilityState === "visible") void refresh(true); }, pollMs);
    return () => { window.clearTimeout(t0); window.clearInterval(id); };
  }, [active, pollMs]);
  return { ...snapshot, loading: loading && !snapshot.rows.length, reload: () => refresh(true) };
}
