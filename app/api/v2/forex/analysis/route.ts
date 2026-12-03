import { FxDataUnavailable, getFxCandles, isFxPair, supportedFxTimeframe } from "@/lib/market-data/forex-yahoo";
import { calculateV2Context, AnalysisInputError, type AnalysisPayload } from "@/lib/trading/v2/stateless-analysis";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Per-instance, best-effort response caching; NOT a distributed rate limiter.
const cache = new Map<string, { value: AnalysisPayload; expiresAt: number }>();
const inFlight = new Map<string, Promise<AnalysisPayload>>();

function fail(error: string, status: number) {
  return Response.json({ success: false, error }, { status, headers: { "Cache-Control": "no-store" } });
}

/** Rule-based read of a forex pair from free public candles (no broker account needed). */
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const symbol = (query.get("symbol") ?? "").toUpperCase();
  const timeframe = (query.get("timeframe") ?? "").toLowerCase();
  if (!isFxPair(symbol) || !supportedFxTimeframe(timeframe)) return fail("Pair forex atau timeframe tidak didukung", 400);

  const key = `${symbol}:${timeframe}`;
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) return Response.json({ success: true, ...hit.value, cache: "HIT" }, { headers: { "Cache-Control": "no-store" } });

  let pending = inFlight.get(key);
  if (!pending) {
    pending = (async () => {
      const { candles, duration } = await getFxCandles(symbol, timeframe);
      const value = calculateV2Context({
        symbol, timeframe, duration, candles, provider: "yahoo", marketType: "forex", volumeKind: "range_proxy",
        // Forex closes on weekends; never fabricate missing bars.
        requireContinuousHistory: false,
      });
      if (cache.size >= 60) { const oldest = cache.keys().next().value; if (oldest) cache.delete(oldest); }
      cache.set(key, { value, expiresAt: Date.now() + Math.min(60_000, Math.max(15_000, duration / 4)) });
      return value;
    })().finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
  }
  try {
    return Response.json({ success: true, ...(await pending) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AnalysisInputError) {
      const closed = /stale|closed/i.test(error.message);
      return fail(closed ? "Pasar forex sedang tutup (akhir pekan atau libur)." : error.message, error.status);
    }
    if (error instanceof FxDataUnavailable) return fail(error.message, 502);
    return fail("Data forex sedang tidak bisa diambil", 502);
  }
}
