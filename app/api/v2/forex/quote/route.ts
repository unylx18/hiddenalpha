import { FX_SYMBOLS, getFxQuote, isFxPair, type FxQuote } from "@/lib/market-data/forex-yahoo";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const cache = new Map<string, { value: FxQuote; expiresAt: number }>();

/** Latest forex prices, e.g. ?symbols=EURUSD,GBPUSD (all pairs when omitted). */
export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("symbols");
  const wanted = (raw ? raw.toUpperCase().split(",") : FX_SYMBOLS).filter(isFxPair).slice(0, 12);
  const quotes = await Promise.all(wanted.map(async s => {
    const hit = cache.get(s);
    if (hit && hit.expiresAt > Date.now()) return hit.value;
    try {
      const value = await getFxQuote(s);
      cache.set(s, { value, expiresAt: Date.now() + 15_000 });
      return value;
    } catch { return hit?.value ?? null; }
  }));
  return Response.json({ success: true, quotes: quotes.filter(Boolean) }, { headers: { "Cache-Control": "public, s-maxage=10, stale-while-revalidate=30" } });
}
