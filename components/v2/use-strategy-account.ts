"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FeedSignal } from "@/lib/trading/v2/signal-feed";
import { strategySnapshot } from "@/lib/trading/v2/strategy-account";

type Snapshot = { closed: FeedSignal[]; replay: FeedSignal[] };
let inFlight: Promise<Snapshot> | null = null;
function fetchSnapshot() {
  if (!inFlight) {
    inFlight = (async () => {
      const res = await fetch("/api/v2/signals?history=model", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok || !data.success || !Array.isArray(data.closed) || !Array.isArray(data.replay)) {
        throw new Error("Complete model history unavailable");
      }
      return { closed: data.closed, replay: data.replay } as Snapshot;
    })().finally(() => { inFlight = null; });
  }
  return inFlight;
}

// Closed history is fetched atomically; never render the incomplete live-only balance.
// Retain the last complete snapshot during refresh and retry on subsequent polls.
export function useStrategyAccount(liveHistory: readonly FeedSignal[], liveUpdatedAt: number | null) {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [modelError, setModelError] = useState(false);
  const reloadModel = useCallback(async (signal?: AbortSignal) => {
    try {
      const next = await fetchSnapshot();
      if (!signal?.aborted) { setSnapshot(next); setModelError(false); }
    } catch {
      if (!signal?.aborted) setModelError(true);
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void reloadModel(controller.signal), 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [reloadModel, liveUpdatedAt]);
  const model = useMemo(() => strategySnapshot(liveHistory, snapshot?.closed ?? [], snapshot?.replay ?? []), [liveHistory, snapshot]);
  return { ...model, modelReady: snapshot !== null && liveUpdatedAt !== null, modelError, reloadModel };
}
