import { getUniverse } from "@/lib/market-data/bybit-universe";
import { marketPulse } from "@/lib/trading/v2/market-pulse";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Market Radar: every trading Bybit USDT perpetual plus a breadth summary. */
export async function GET() {
  try {
    const { rows, fetchedAt, stale } = await getUniverse();
    return Response.json({ success: true, rows, pulse: marketPulse(rows), fetchedAt: new Date(fetchedAt).toISOString(), stale },
      { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.warn("[radar] market unavailable", error instanceof Error ? error.message : "Unknown failure");
    return Response.json({ success: false, error: "Data pasar sedang tidak tersedia. Coba lagi." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
