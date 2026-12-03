import { getBybitKlines } from "@/lib/market-data/bybit";
import { isListedPerp } from "@/lib/market-data/bybit-universe";
import { getBybitTimeframe } from "@/lib/market-data/config/timeframes";
import { isPerpSymbol } from "@/lib/trading/v2/market-pulse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TIMEFRAMES = new Set(["5m", "15m", "1h", "4h", "1d"]);

/** Raw OHLC candles for the signal detail chart (oldest first, times in seconds). */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const symbol = (params.get("symbol") ?? "").toUpperCase();
  const tf = params.get("tf") ?? "1h";
  const limit = Math.min(Math.max(Number(params.get("limit") ?? 300) || 300, 20), 1000);
  const end = Number(params.get("end") ?? 0) || undefined;
  if (!isPerpSymbol(symbol) || !TIMEFRAMES.has(tf) || !(await isListedPerp(symbol))) {
    return Response.json({ success: false, error: "Pair atau timeframe tidak dikenal" }, { status: 400 });
  }
  try {
    const raw = await getBybitKlines(symbol, getBybitTimeframe(tf), limit, end, AbortSignal.timeout(8_000));
    const candles = raw.filter(k => Number.isFinite(k.openTime) && k.openTime > 0)
      .map(k => ({ time: Math.floor(k.openTime / 1000), open: Number(k.open), high: Number(k.high), low: Number(k.low), close: Number(k.close) }))
      .sort((a, b) => a.time - b.time);
    return Response.json({ success: true, symbol, tf, candles }, { headers: { "Cache-Control": "private, max-age=15" } });
  } catch {
    return Response.json({ success: false, error: "Data candle sedang tidak tersedia" }, { status: 502 });
  }
}
