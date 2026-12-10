"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { isClosedStatus } from "@/lib/trading/v2/closed-trade";
import type { FeedSignal } from "@/lib/trading/v2/signal-feed";
import { strategyAccount } from "@/lib/trading/v2/strategy-account";

// Both the list and the detail use the same source history and market-specific journey.
export function useStrategyAccount(liveHistory: readonly FeedSignal[]) {
  const [backtest, setBacktest] = useState<FeedSignal[] | null>(null);
  const [backtestError, setBacktestError] = useState(false);
  const loadBacktest = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch("/api/v2/signals?history=backtest", { cache: "no-store", signal });
      const j = await res.json();
      if (!res.ok || !j.success || !Array.isArray(j.history)) throw new Error("Backtest history unavailable");
      if (!signal?.aborted) {
        setBacktest((j.history as FeedSignal[]).filter(s => s.source === "replay" && isClosedStatus(s.status)));
        setBacktestError(false);
      }
    } catch {
      if (!signal?.aborted) setBacktestError(true);
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void loadBacktest(controller.signal), 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [loadBacktest]);
  const model = useMemo(() => strategyAccount(liveHistory, backtest ?? []), [liveHistory, backtest]);
  return { ...model, backtest, backtestError, loadBacktest };
}
