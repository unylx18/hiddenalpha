import { getBybitKlines } from "@/lib/market-data/bybit";
import { getBybitTimeframe } from "@/lib/market-data/config/timeframes";
import { calculateV2Context, type AnalysisCandle } from "@/lib/trading/v2/stateless-analysis";
import { buildSignalPlan } from "@/lib/trading/v2/signal-plan";
import { DEFAULT_LIFECYCLE, resolveSignal, suggestedLeverage } from "@/lib/trading/v2/signal-lifecycle";
import { DEFAULT_SELECTION, HIGHER_TIMEFRAME, selectSignals, type Bias, type SelectionOptions } from "@/lib/trading/v2/signal-selection";

/**
 * Shared signal job used by both the Vercel cron route and the Supabase Edge
 * Function. Storage is injected so the same logic runs with supabase-js
 * (Next.js) or plain PostgREST fetch (Deno).
 */
export const SCAN_SYMBOLS = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "BNBUSDT", "DOGEUSDT",
  "ADAUSDT", "AVAXUSDT", "LINKUSDT", "SUIUSDT", "LTCUSDT", "DOTUSDT"];
// 15m is off: with ~0.4% stops, taker fees cost ~0.2R per trade and the 30-day
// replay was deeply negative after fees (docs/signal-engine-replay.md).
export const SCAN_TIMEFRAMES = ["1h"] as const;
export const BAR_MS: Record<string, number> = { "5m": 300_000, "15m": 900_000, "1h": 3_600_000, "4h": 14_400_000 };
const CANDLE_MS = 300_000; // lifecycle is resolved on 5m candles

export type ActiveSignal = {
  id: string; symbol: string; timeframe: string; side: "LONG" | "SHORT";
  entry: string | number; stop: string | number; take_profit: string | number;
  signal_at: string; status: string;
};
export type NewSignal = Record<string, unknown> & { symbol: string; timeframe: string };
export type SignalStore = {
  listActive(): Promise<ActiveSignal[]>;
  update(id: string, patch: Record<string, unknown>): Promise<void>;
  insert(rows: NewSignal[]): Promise<number>;
};
export type ScanResult = { checked: number; statusChanges: number; scanned: number; candidates: number; published: number; filtered: number; errors: number; at: string };

async function inBatches<T, R>(items: T[], size: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...await Promise.all(items.slice(i, i + size).map(fn)));
  return out;
}

export async function analyze(symbol: string, timeframe: string) {
  const raw = await getBybitKlines(symbol, getBybitTimeframe(timeframe), 310, undefined, AbortSignal.timeout(8_000));
  const candles: AnalysisCandle[] = raw
    .filter(r => Number.isFinite(r.openTime) && r.openTime > 0)
    .map(r => ({ openTime: r.openTime, timestamp: new Date(r.openTime).toISOString(), open: Number(r.open),
      high: Number(r.high), low: Number(r.low), close: Number(r.close), volume: Number(r.volume) }));
  return calculateV2Context({ symbol, timeframe, duration: BAR_MS[timeframe], candles, provider: "bybit",
    marketType: "crypto", volumeKind: "traded_contracts", requireContinuousHistory: true });
}


export type AnalysisResult = Awaited<ReturnType<typeof calculateV2Context>>;

/** Turns one analysis into a publishable signal candidate, or null for NO_TRADE. */
export function buildCandidate(symbol: string, timeframe: string, payload: AnalysisResult, htfBias: Bias | null) {
  const a = payload.alpha as AnalysisResult["alpha"] & {
    keyLevels?: { referenceClose: number; r1: number | null; r2: number | null; s1: number | null; s2: number | null };
    reasons?: string[];
  };
  if (!a?.keyLevels) return null;
  const plan = buildSignalPlan({
    bias: a.market.bias, confidence: a.market.confidence, close: a.keyLevels.referenceClose,
    atr: a.volatility?.value ?? null, levels: a.keyLevels,
  });
  if (plan.status !== "SIGNAL") return null;
  const htf = HIGHER_TIMEFRAME[timeframe];
  const reasons = [`${htf} trend: ${htfBias ?? "unavailable"}`, ...(Array.isArray(a.reasons) ? a.reasons : [])].slice(0, 8);
  return {
    symbol, timeframe, side: plan.side, confidence: plan.confidence, htfBias,
    row: {
      symbol, timeframe, side: plan.side, entry: plan.entry, stop: plan.stop,
      take_profit: plan.tp1, take_profit_2: plan.tp2,
      leverage: suggestedLeverage(plan.entry, plan.stop),
      confidence: Math.round(plan.confidence),
      bar_time: a.timestamp, signal_at: payload.lastClosedAt ?? new Date(Date.parse(a.timestamp) + BAR_MS[timeframe]).toISOString(),
      status: "PENDING", source: "live", reasons,
    } as NewSignal,
  };
}

export async function runSignalScan(store: SignalStore, now = Date.now(), selection: SelectionOptions = DEFAULT_SELECTION): Promise<ScanResult> {
  let errors = 0;
  const active = await store.listActive();

  const updates = await inBatches(active, 4, async row => {
    try {
      const klines = await getBybitKlines(row.symbol, "5", 1000, undefined, AbortSignal.timeout(8_000));
      const candles = klines.map(k => ({ openTime: k.openTime, high: Number(k.high), low: Number(k.low), close: Number(k.close) }));
      const r = resolveSignal({
        side: row.side, entry: Number(row.entry), stop: Number(row.stop),
        takeProfit: Number(row.take_profit), signalAt: Date.parse(row.signal_at),
      }, candles, now, { ...DEFAULT_LIFECYCLE, candleMs: CANDLE_MS, barMs: BAR_MS[row.timeframe] ?? 3_600_000 });
      const iso = (v: number | null) => (v === null ? null : new Date(v).toISOString());
      await store.update(row.id, {
        status: r.status, filled_at: iso(r.filledAt), closed_at: iso(r.closedAt),
        exit_price: r.exitPrice, result_r: r.resultR, result_pct: r.resultPct,
        ambiguous: r.ambiguous, last_checked_at: new Date(now).toISOString(),
      });
      return { status: r.status as string, changed: r.status !== row.status ? 1 : 0 };
    } catch { errors++; return { status: row.status, changed: 0 }; }
  });

  // Signals that just closed free their symbol and side budget.
  const stillActive = active
    .map((row, i) => ({ symbol: row.symbol, side: row.side, status: updates[i].status }))
    .filter(a => a.status === "PENDING" || a.status === "OPEN");
  const busy = new Set(stillActive.map(a => a.symbol));
  const free = SCAN_SYMBOLS.filter(s => !busy.has(s));
  const frames = [...new Set(SCAN_TIMEFRAMES.flatMap(tf => [tf, HIGHER_TIMEFRAME[tf]]))];
  const jobs = free.flatMap(symbol => frames.map(timeframe => ({ symbol, timeframe })));
  const analyses = new Map<string, AnalysisResult>();
  await inBatches(jobs, 6, async ({ symbol, timeframe }) => {
    try { analyses.set(`${symbol}|${timeframe}`, await analyze(symbol, timeframe)); } catch { errors++; }
  });

  const candidates = free.flatMap(symbol => SCAN_TIMEFRAMES.flatMap(timeframe => {
    const payload = analyses.get(`${symbol}|${timeframe}`);
    if (!payload) return [];
    const htf = analyses.get(`${symbol}|${HIGHER_TIMEFRAME[timeframe]}`);
    const c = buildCandidate(symbol, timeframe, payload, htf?.alpha.market.bias ?? null);
    return c ? [c] : [];
  }));
  const { selected } = selectSignals(candidates, stillActive, selection);
  const fresh = selected.map(c => c.row);
  const published = fresh.length ? await store.insert(fresh) : 0;

  return { checked: active.length, statusChanges: updates.reduce<number>((x, u) => x + u.changed, 0),
    scanned: jobs.length, candidates: candidates.length, published, filtered: candidates.length - selected.length,
    errors, at: new Date(now).toISOString() };
}
