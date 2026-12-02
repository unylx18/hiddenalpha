/**
 * Market Radar model: normalises Bybit linear tickers and summarises market breadth.
 * Pure and dependency-free so it can be unit tested and shared by server and client.
 */

export type RadarRow = {
  symbol: string;
  base: string;
  price: number;
  /** 24h change in percent, e.g. -1.25 */
  change24h: number;
  /** 24h quote turnover in USDT */
  turnover24h: number;
  /** Current funding rate per settlement, e.g. 0.0001 = 0.01% */
  funding: number | null;
  /** Hours between settlements (1, 2, 4 or 8) */
  fundingHours: number | null;
  /** Open interest in USDT */
  openInterest: number | null;
  high24h: number;
  low24h: number;
  /** Where the price sits in today's range: 0 = at the low, 1 = at the high */
  rangePos: number | null;
};

export type MarketPulse = {
  pairs: number;
  advancing: number;
  declining: number;
  /** Share of pairs up over 24h, 0..1 */
  breadth: number;
  /** Turnover-weighted average 24h change, percent */
  weightedChange: number;
  turnover24h: number;
  /** Turnover-weighted average funding rate (per 8h equivalent) */
  avgFunding8h: number | null;
  /** Pairs whose funding is beyond +/-0.05% per 8h */
  extremeFunding: number;
  btcChange: number | null;
  mood: "risk-on" | "risk-off" | "mixed";
  headline: string;
  detail: string;
};

const PERP = /^[A-Z0-9]{2,24}USDT$/;
/** Bybit USDT perpetual symbol shape (dated futures contain a dash and are excluded). */
export function isPerpSymbol(value: string): boolean {
  return PERP.test(value);
}

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
};

type RawTicker = Record<string, unknown>;

/** Normalise one Bybit v5 linear ticker. Returns null for anything unusable. */
export function toRadarRow(t: RawTicker, fundingIntervalMin?: number): RadarRow | null {
  const symbol = typeof t.symbol === "string" ? t.symbol : "";
  if (!isPerpSymbol(symbol)) return null;
  const price = num(t.lastPrice), pct = num(t.price24hPcnt), turnover = num(t.turnover24h);
  const high = num(t.highPrice24h), low = num(t.lowPrice24h);
  if (price === null || price <= 0 || pct === null || turnover === null || turnover <= 0 || high === null || low === null) return null;
  const funding = num(t.fundingRate);
  const oi = num(t.openInterestValue);
  const span = high - low;
  return {
    symbol,
    base: symbol.slice(0, -4),
    price,
    change24h: pct * 100,
    turnover24h: turnover,
    funding,
    fundingHours: fundingIntervalMin ? fundingIntervalMin / 60 : null,
    openInterest: oi,
    high24h: high,
    low24h: low,
    rangePos: span > 0 ? Math.min(1, Math.max(0, (price - low) / span)) : null,
  };
}

/** Funding normalised to an 8-hour period so 1h/4h/8h contracts compare fairly. */
export function funding8h(row: Pick<RadarRow, "funding" | "fundingHours">): number | null {
  if (row.funding === null) return null;
  return row.funding * (8 / (row.fundingHours ?? 8));
}

export const EXTREME_FUNDING_8H = 0.0005;
/** Averages describe the liquid market; thin pairs and meme spikes would otherwise dominate. */
export const PULSE_LIQUID_USD = 20_000_000;
const clip = (v: number, lim: number) => Math.max(-lim, Math.min(lim, v));

const pct = (v: number, d = 1) => `${v > 0 ? "+" : ""}${v.toFixed(d)}%`;

export function marketPulse(rows: readonly RadarRow[]): MarketPulse {
  const pairs = rows.length;
  const advancing = rows.filter(r => r.change24h > 0).length;
  const declining = rows.filter(r => r.change24h < 0).length;
  const breadth = pairs ? advancing / pairs : 0;
  const turnover24h = rows.reduce((s, r) => s + r.turnover24h, 0);
  const liquid = rows.filter(r => r.turnover24h >= PULSE_LIQUID_USD);
  const base = liquid.length >= 5 ? liquid : rows;
  const baseTurnover = base.reduce((s, r) => s + r.turnover24h, 0);
  const weightedChange = baseTurnover ? base.reduce((s, r) => s + clip(r.change24h, 20) * r.turnover24h, 0) / baseTurnover : 0;
  let fw = 0, fs = 0, extremeFunding = 0;
  for (const r of rows) {
    const f = funding8h(r);
    if (f === null) continue;
    if (Math.abs(f) >= EXTREME_FUNDING_8H) extremeFunding++;
    if (base !== rows && r.turnover24h < PULSE_LIQUID_USD) continue;
    fw += r.turnover24h; fs += clip(f, 0.003) * r.turnover24h;
  }
  const avgFunding8h = fw ? fs / fw : null;
  const btc = rows.find(r => r.symbol === "BTCUSDT");
  const btcChange = btc ? btc.change24h : null;

  const mood: MarketPulse["mood"] = breadth >= 0.6 && weightedChange > 0 ? "risk-on"
    : breadth <= 0.4 && weightedChange < 0 ? "risk-off" : "mixed";
  const headline = mood === "risk-on" ? "Pasar sedang risk-on"
    : mood === "risk-off" ? "Pasar sedang risk-off" : "Pasar bergerak campur";

  const parts: string[] = [];
  parts.push(`${Math.round(breadth * 100)}% dari ${pairs} pair naik dalam 24 jam`);
  if (btcChange !== null) parts.push(`BTC ${pct(btcChange)}`);
  if (avgFunding8h !== null) {
    const f = avgFunding8h * 100;
    parts.push(f > 0.02 ? `funding rata-rata ${f.toFixed(3)}% per 8 jam, posisi long ramai`
      : f < -0.005 ? `funding rata-rata ${f.toFixed(3)}% per 8 jam, posisi short ramai`
      : `funding rata-rata netral (${f.toFixed(3)}% per 8 jam)`);
  }
  if (extremeFunding) parts.push(`${extremeFunding} pair dengan funding ekstrem`);
  const detail = parts.join(" · ");

  return { pairs, advancing, declining, breadth, weightedChange, turnover24h, avgFunding8h, extremeFunding, btcChange, mood, headline, detail };
}

/** Compact USD formatting: 1.2B, 340M, 12.5K. */
export function compactUsd(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  if (a >= 1e9) return `$${(v / 1e9).toFixed(a >= 1e10 ? 1 : 2)}B`;
  if (a >= 1e6) return `$${(v / 1e6).toFixed(a >= 1e8 ? 0 : 1)}M`;
  if (a >= 1e3) return `$${(v / 1e3).toFixed(0)}K`;
  return `$${v.toFixed(0)}`;
}

/** Price with sensible precision for anything from BTC to sub-cent memecoins. */
export function formatPrice(v: number): string {
  if (!Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  const d = a >= 1000 ? 2 : a >= 1 ? 4 : a >= 0.01 ? 5 : a >= 0.0001 ? 7 : 9;
  return v.toLocaleString("en-US", { minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d });
}

/** Deterministic accent colour for a coin without a curated badge. */
export function symbolHue(base: string): number {
  let h = 0;
  for (let i = 0; i < base.length; i++) h = (h * 31 + base.charCodeAt(i)) % 360;
  return h;
}
