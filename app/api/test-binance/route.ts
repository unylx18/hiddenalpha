import { getBybitKlines } from "@/lib/market-data/bybit";

export async function GET() {
  // Debug endpoint: never exposed on production deployments.
  if (process.env.VERCEL_ENV === "production" || process.env.NODE_ENV === "production") {
    return Response.json({ success: false, error: "Not found" }, { status: 404 });
  }

  try {
    const candles = await getBybitKlines("BTCUSDT", "1", 5);

    return Response.json({
      success: true,
      provider: "bybit",
      symbol: "BTCUSDT",
      timeframe: "1m",
      count: candles.length,
      data: candles,
    });
  } catch (error) {
    return Response.json(
      {
        success: false,
        error: error instanceof Error ? error.message : String(error),
      },
      { status: 500 }
    );
  }
}