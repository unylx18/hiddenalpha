import { getBybitTicker } from "@/lib/market-data/bybit-ticker";
import { WATCH_SYMBOLS } from "@/lib/trading/v2/market-watch";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Single-symbol Bybit ticker for the live quote card (allowlisted symbols only). */
export async function GET(request: Request) {
  const symbol = new URL(request.url).searchParams.get("symbol") ?? "BTCUSDT";
  if (!(WATCH_SYMBOLS as readonly string[]).includes(symbol)) {
    return Response.json({ success: false, error: "Unknown symbol" }, { status: 400 });
  }
  try {
    const ticker = await getBybitTicker(symbol, AbortSignal.timeout(6_000));
    return Response.json({ success: true, provider: "bybit", ticker }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ success: false, error: "Bybit ticker temporarily unavailable" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
