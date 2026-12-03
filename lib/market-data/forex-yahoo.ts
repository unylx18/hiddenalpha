/**
 * Free forex candles (no API key) from Yahoo Finance's public chart endpoint.
 * Read-only, completed candles only. Yahoo has no traded volume for currencies, so
 * `volume` carries the candle's high-low range as an activity proxy (volumeKind "range_proxy").
 * Unofficial endpoint: it can change or rate-limit, so every failure maps to a clear error.
 */
export const FX_PAIRS = {
  EURUSD: { yahoo: "EURUSD=X", name: "Euro / Dolar AS" },
  GBPUSD: { yahoo: "GBPUSD=X", name: "Pound / Dolar AS" },
  USDJPY: { yahoo: "JPY=X", name: "Dolar AS / Yen" },
  AUDUSD: { yahoo: "AUDUSD=X", name: "Dolar Australia / Dolar AS" },
  USDCAD: { yahoo: "CAD=X", name: "Dolar AS / Dolar Kanada" },
  USDCHF: { yahoo: "CHF=X", name: "Dolar AS / Franc Swiss" },
  NZDUSD: { yahoo: "NZDUSD=X", name: "Dolar NZ / Dolar AS" },
  EURJPY: { yahoo: "EURJPY=X", name: "Euro / Yen" },
  GBPJPY: { yahoo: "GBPJPY=X", name: "Pound / Yen" },
} as const;
export type FxPair = keyof typeof FX_PAIRS;
export const FX_SYMBOLS = Object.keys(FX_PAIRS) as FxPair[];
export const isFxPair = (s: string): s is FxPair => Object.prototype.hasOwnProperty.call(FX_PAIRS, s);

export type FxCandle = { openTime: number; timestamp: string; open: number; high: number; low: number; close: number; volume: number };

const MIN = 60_000, H = 3_600_000;
/** Yahoo interval, range and how many native candles make one requested candle. */
const PLAN: Record<string, { interval: string; range: string; group: number; ms: number }> = {
  "1m": { interval: "1m", range: "5d", group: 1, ms: MIN },
  "3m": { interval: "1m", range: "5d", group: 3, ms: 3 * MIN },
  "5m": { interval: "5m", range: "1mo", group: 1, ms: 5 * MIN },
  "15m": { interval: "15m", range: "1mo", group: 1, ms: 15 * MIN },
  "1h": { interval: "60m", range: "3mo", group: 1, ms: H },
  "4h": { interval: "60m", range: "6mo", group: 4, ms: 4 * H },
  "1d": { interval: "1d", range: "2y", group: 1, ms: 24 * H },
};
export const supportedFxTimeframe = (tf: string) => Object.prototype.hasOwnProperty.call(PLAN, tf);

export class FxDataUnavailable extends Error {}

type YahooChart = { chart?: { result?: { timestamp?: number[]; indicators?: { quote?: { open?: (number | null)[]; high?: (number | null)[]; low?: (number | null)[]; close?: (number | null)[] }[] } }[] | null; error?: { description?: string } | null } };

/** Pure: Yahoo payload -> sorted, de-duplicated, valid native candles. Unit tested. */
export function parseYahooChart(json: YahooChart): FxCandle[] {
  const r = json.chart?.result?.[0];
  const q = r?.indicators?.quote?.[0];
  if (!r?.timestamp || !q) throw new FxDataUnavailable(json.chart?.error?.description ?? "Data forex tidak tersedia");
  const out: FxCandle[] = [];
  r.timestamp.forEach((t, i) => {
    const o = q.open?.[i], h = q.high?.[i], l = q.low?.[i], c = q.close?.[i];
    if (![o, h, l, c].every(v => typeof v === "number" && Number.isFinite(v) && v > 0)) return;
    const hi = Math.max(h!, o!, c!), lo = Math.min(l!, o!, c!);
    out.push({ openTime: t * 1000, timestamp: new Date(t * 1000).toISOString(), open: o!, high: hi, low: lo, close: c!, volume: hi - lo });
  });
  return out.sort((a, b) => a.openTime - b.openTime).filter((c, i, a) => i === 0 || c.openTime !== a[i - 1].openTime);
}

/** Pure: combine native candles into aligned buckets of `ms`, keeping only complete groups. */
export function groupCandles(rows: FxCandle[], ms: number, group: number): FxCandle[] {
  if (group === 1) return rows;
  const buckets = new Map<number, FxCandle[]>();
  for (const r of rows) {
    const b = Math.floor(r.openTime / ms) * ms;
    (buckets.get(b) ?? buckets.set(b, []).get(b)!).push(r);
  }
  const out: FxCandle[] = [];
  for (const [b, list] of [...buckets.entries()].sort((x, y) => x[0] - y[0])) {
    if (list.length !== group) continue; // incomplete or gappy bucket: never fabricate
    out.push({ openTime: b, timestamp: new Date(b).toISOString(), open: list[0].open, close: list.at(-1)!.close,
      high: Math.max(...list.map(x => x.high)), low: Math.min(...list.map(x => x.low)), volume: list.reduce((s, x) => s + x.volume, 0) });
  }
  return out;
}

export async function getFxCandles(pair: FxPair, timeframe: string): Promise<{ candles: FxCandle[]; duration: number }> {
  const plan = PLAN[timeframe];
  if (!plan) throw new FxDataUnavailable("Timeframe tidak didukung");
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(FX_PAIRS[pair].yahoo)}?interval=${plan.interval}&range=${plan.range}&includePrePost=false`;
  let res: Response;
  try {
    res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; HiddenAlpha/1.0)", Accept: "application/json" }, signal: AbortSignal.timeout(8000), cache: "no-store" });
  } catch { throw new FxDataUnavailable("Sumber data forex tidak merespons"); }
  if (!res.ok) throw new FxDataUnavailable(`Sumber data forex menolak (${res.status})`);
  const native = parseYahooChart(await res.json() as YahooChart);
  return { candles: groupCandles(native, plan.ms, plan.group), duration: plan.ms };
}

export type FxQuote = { symbol: FxPair; price: number; change24h: number | null; high24h: number | null; low24h: number | null; at: string };

/** Latest price and change versus the previous daily close. */
export async function getFxQuote(pair: FxPair): Promise<FxQuote> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(FX_PAIRS[pair].yahoo)}?interval=5m&range=1d`;
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; HiddenAlpha/1.0)", Accept: "application/json" }, signal: AbortSignal.timeout(6000), cache: "no-store" });
  if (!res.ok) throw new FxDataUnavailable(`Sumber data forex menolak (${res.status})`);
  const j = await res.json() as { chart?: { result?: { meta?: { regularMarketPrice?: number; chartPreviousClose?: number; previousClose?: number; regularMarketDayHigh?: number; regularMarketDayLow?: number; regularMarketTime?: number } }[] } };
  const m = j.chart?.result?.[0]?.meta;
  const price = Number(m?.regularMarketPrice), prev = Number(m?.chartPreviousClose ?? m?.previousClose);
  if (!(price > 0)) throw new FxDataUnavailable("Harga forex tidak tersedia");
  return { symbol: pair, price, change24h: prev > 0 ? ((price - prev) / prev) * 100 : null,
    high24h: Number(m?.regularMarketDayHigh) || null, low24h: Number(m?.regularMarketDayLow) || null,
    at: new Date((m?.regularMarketTime ?? Date.now() / 1000) * 1000).toISOString() };
}
