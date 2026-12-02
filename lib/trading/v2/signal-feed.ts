/** Shared types and mapping for the public signal feed (server and client). */
import type { SignalStatus } from "./signal-lifecycle";

export type SignalRow = {
  id: string;
  symbol: string;
  timeframe: string;
  side: "LONG" | "SHORT";
  entry: number | string;
  stop: number | string;
  take_profit: number | string;
  take_profit_2: number | string | null;
  leverage: number;
  confidence: number;
  status: SignalStatus;
  signal_at: string;
  filled_at: string | null;
  closed_at: string | null;
  exit_price: number | string | null;
  result_r: number | string | null;
  result_pct: number | string | null;
  ambiguous: boolean;
  source: "live" | "replay";
};

export type FeedSignal = {
  id: string;
  symbol: string;
  timeframe: string;
  side: "LONG" | "SHORT";
  entry: number;
  stop: number;
  takeProfit: number;
  leverage: number;
  confidence: number;
  status: SignalStatus;
  signalAt: string;
  filledAt: string | null;
  closedAt: string | null;
  exitPrice: number | null;
  resultR: number | null;
  resultPct: number | null;
  ambiguous: boolean;
  source: "live" | "replay";
};

const num = (v: number | string | null) => (v === null || v === undefined ? null : Number(v));

export function toFeedSignal(r: SignalRow): FeedSignal {
  return {
    id: r.id, symbol: r.symbol, timeframe: r.timeframe, side: r.side,
    entry: Number(r.entry), stop: Number(r.stop), takeProfit: Number(r.take_profit),
    leverage: r.leverage, confidence: r.confidence, status: r.status,
    signalAt: r.signal_at, filledAt: r.filled_at, closedAt: r.closed_at,
    exitPrice: num(r.exit_price), resultR: num(r.result_r), resultPct: num(r.result_pct),
    ambiguous: r.ambiguous, source: r.source,
  };
}

export type FeedStats = { closed: number; wins: number; losses: number; winRate: number | null; totalR: number; active: number };

export function feedStats(items: readonly FeedSignal[]): FeedStats {
  const closed = items.filter(s => s.status === "WIN" || s.status === "LOSS" || s.status === "TIMEOUT");
  const wins = closed.filter(s => (s.resultR ?? 0) > 0).length;
  const losses = closed.length - wins;
  return {
    closed: closed.length, wins, losses,
    winRate: closed.length ? Math.round((wins / closed.length) * 100) : null,
    totalR: Number(closed.reduce((sum, s) => sum + (s.resultR ?? 0), 0).toFixed(2)),
    active: items.filter(s => s.status === "PENDING" || s.status === "OPEN").length,
  };
}
