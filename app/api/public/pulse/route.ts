import { getUniverse } from "@/lib/market-data/bybit-universe";
import { marketPulse } from "@/lib/trading/v2/market-pulse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Public teaser for the landing page: market breadth and the 24 most traded pairs.
 * No account data; cached at the edge for 30 s.
 */
export async function GET() {
  try {
    const { rows, fetchedAt } = await getUniverse();
    const top = rows.slice(0, 24).map(r => ({ symbol: r.symbol, base: r.base, price: r.price, change24h: r.change24h, turnover24h: r.turnover24h }));
    return Response.json({ success: true, pulse: marketPulse(rows), top, fetchedAt: new Date(fetchedAt).toISOString() },
      { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120" } });
  } catch (error) {
    console.warn("[public-pulse] market unavailable", error instanceof Error ? error.message : "Unknown failure");
    return Response.json({ success: false }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
