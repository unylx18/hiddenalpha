"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FeedSignal, FeedStats } from "@/lib/trading/v2/signal-feed";

export type FeedState = { items: FeedSignal[]; stats: FeedStats | null; error: string; loading: boolean; updatedAt: number | null };

/** Polls the public signal feed. `onNew` fires for signals that appear after the first load. */
export function useSignalFeed(intervalMs = 30_000, onNew?: (fresh: FeedSignal[]) => void) {
  const [state, setState] = useState<FeedState>({ items: [], stats: null, error: "", loading: true, updatedAt: null });
  const known = useRef<Set<string> | null>(null);
  const onNewRef = useRef(onNew);
  useEffect(() => { onNewRef.current = onNew; }, [onNew]);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/v2/signals?limit=100", { cache: "no-store" });
      const j = await res.json();
      if (!res.ok || !j.success) throw new Error(j.error ?? "Signal feed unavailable");
      const items = j.items as FeedSignal[];
      if (known.current) {
        const fresh = items.filter(s => !known.current!.has(s.id) && s.source === "live");
        if (fresh.length) onNewRef.current?.(fresh);
      }
      known.current = new Set(items.map(s => s.id));
      setState({ items, stats: j.stats, error: "", loading: false, updatedAt: Date.now() });
    } catch (e) {
      setState(s => ({ ...s, loading: false, error: e instanceof Error ? e.message : "Signal feed unavailable" }));
    }
  }, []);

  useEffect(() => {
    const first = window.setTimeout(load, 0);
    const id = window.setInterval(load, intervalMs);
    return () => { window.clearTimeout(first); window.clearInterval(id); };
  }, [load, intervalMs]);

  return { ...state, reload: load };
}

export function timeAgo(iso: string, now = Date.now()) {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function formatPrice(v: number) {
  const d = v >= 1000 ? 2 : v >= 10 ? 3 : v >= 1 ? 4 : 6;
  return v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}
