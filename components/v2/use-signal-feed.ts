"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { dictionary } from "@/lib/i18n/dictionary";
import type { LockedOpenByMarket } from "@/lib/trading/v2/open-pnl";
import type { FeedSignal, FeedStats, SignalTeaser, TierStat, TopWin } from "@/lib/trading/v2/signal-feed";

export type EngineStat = { engine: string; active_engine: boolean; closed: number; wins: number; net_r: number; first_signal: string | null; last_signal: string | null; open_now: number };
export type FeedState = { items: FeedSignal[]; history: FeedSignal[]; stats: FeedStats | null; engines: EngineStat[];
  teasers: SignalTeaser[]; topWins: TopWin[]; tierStats: TierStat[]; lockedOpen: LockedOpenByMarket | null; error: string; loading: boolean; updatedAt: number | null };

/*
 * One shared poller for every component on the page (bell, feed table, ...):
 * a single request per interval instead of one per mounted component.
 */
type Listener = { onState: (s: FeedState) => void; onNew?: (fresh: FeedSignal[]) => void; intervalMs: number };
const listeners = new Set<Listener>();
let shared: FeedState = { items: [], history: [], stats: null, engines: [], teasers: [], topWins: [], tierStats: [], lockedOpen: null, error: "", loading: true, updatedAt: null };
let known: Set<string> | null = null;
let timer: number | undefined;
let currentInterval = 0;
let inFlight: Promise<void> | null = null;

async function fetchFeed() {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    try {
      const res = await fetch("/api/v2/signals?limit=200", { cache: "no-store" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.success) throw new Error(j.error ?? "Signal feed unavailable");
      const items = j.items as FeedSignal[];
      if (!Array.isArray(j.history)) throw new Error("Complete signal history unavailable");
      const history = j.history as FeedSignal[];
      if (known) {
        const fresh = items.filter(s => !known!.has(s.id) && s.source === "live");
        if (fresh.length) listeners.forEach(l => l.onNew?.(fresh));
      }
      known = new Set(items.map(s => s.id));
      shared = { items, history, stats: j.stats, engines: Array.isArray(j.engines) ? j.engines : [],
        teasers: Array.isArray(j.teasers) ? j.teasers : [], topWins: Array.isArray(j.topWins) ? j.topWins : [],
        tierStats: Array.isArray(j.tierStats) ? j.tierStats : [], lockedOpen: j.lockedOpen ?? null, error: "", loading: false, updatedAt: Date.now() };
    } catch (e) {
      shared = { ...shared, loading: false, error: e instanceof Error ? e.message : "Signal feed unavailable" };
    } finally {
      inFlight = null;
      listeners.forEach(l => l.onState(shared));
    }
  })();
  return inFlight;
}

function reschedule() {
  const wanted = listeners.size ? Math.min(...[...listeners].map(l => l.intervalMs)) : 0;
  if (wanted === currentInterval) return;
  if (timer !== undefined) window.clearInterval(timer);
  timer = undefined;
  currentInterval = wanted;
  if (wanted > 0) timer = window.setInterval(() => { if (document.visibilityState !== "hidden") void fetchFeed(); }, wanted);
}

/** Polls the subscriber signal feed. `onNew` fires for signals that appear after the first load. */
export function useSignalFeed(intervalMs = 30_000, onNew?: (fresh: FeedSignal[]) => void) {
  const [state, setState] = useState<FeedState>(shared);
  const onNewRef = useRef(onNew);
  useEffect(() => { onNewRef.current = onNew; }, [onNew]);

  useEffect(() => {
    const listener: Listener = { onState: setState, onNew: fresh => onNewRef.current?.(fresh), intervalMs };
    listeners.add(listener);
    reschedule();
    if (shared.updatedAt === null || Date.now() - shared.updatedAt > intervalMs) void fetchFeed();
    return () => { listeners.delete(listener); reschedule(); };
  }, [intervalMs]);

  const reload = useCallback(() => fetchFeed(), []);
  return { ...state, reload };
}

export function timeAgo(iso: string, locale: "id" | "en" = "id", now = Date.now()) {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  const b = dictionary[locale].bell;
  if (s < 60) return b.justNow;
  if (s < 3600) return b.minutesAgo(Math.floor(s / 60));
  if (s < 86400) return b.hoursAgo(Math.floor(s / 3600));
  return b.daysAgo(Math.floor(s / 86400));
}

export function formatPrice(v: number) {
  const d = v >= 1000 ? 2 : v >= 10 ? 3 : v >= 1 ? 4 : 6;
  return v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}

/** One-off fetch of a retired engine's signals (archive view). */
export async function fetchEngineFeed(engine: string): Promise<{ items: FeedSignal[]; stats: FeedStats | null }> {
  const res = await fetch(`/api/v2/signals?limit=200&engine=${encodeURIComponent(engine)}`, { cache: "no-store" });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.success) throw new Error(j.error ?? "Arsip tidak tersedia");
  return { items: j.history as FeedSignal[], stats: j.stats as FeedStats };
}
