import { toRadarRow, type RadarRow } from "@/lib/trading/v2/market-pulse";

/**
 * Every Bybit USDT linear perpetual that is trading, from one tickers call
 * (cached 15 s per server instance) plus instrument metadata (cached 1 h).
 */
const API = "https://api.bybit.id";
const TICKERS_TTL = 15_000;
const INSTRUMENTS_TTL = 3_600_000;

type Instruments = { at: number; trading: Map<string, number> }; // symbol -> funding interval (min)
let instruments: Instruments | null = null;
let instrumentsPending: Promise<Instruments> | null = null;
let tickers: { at: number; rows: RadarRow[] } | null = null;
let tickersPending: Promise<RadarRow[]> | null = null;

async function getJson(path: string) {
  const res = await fetch(API + path, { cache: "no-store", signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(`Bybit ${res.status}`);
  const j = await res.json() as { retCode: number; retMsg: string; result: { list?: unknown[]; nextPageCursor?: string } };
  if (j.retCode !== 0) throw new Error(j.retMsg || "Bybit error");
  return j.result;
}

async function loadInstruments(): Promise<Instruments> {
  const trading = new Map<string, number>();
  let cursor = "";
  for (let page = 0; page < 5; page++) {
    const r = await getJson(`/v5/market/instruments-info?category=linear&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    for (const x of (r.list ?? []) as { symbol: string; status: string; quoteCoin: string; contractType: string; fundingInterval?: number }[]) {
      if (x.status === "Trading" && x.quoteCoin === "USDT" && x.contractType === "LinearPerpetual") trading.set(x.symbol, Number(x.fundingInterval) || 480);
    }
    cursor = r.nextPageCursor ?? "";
    if (!cursor) break;
  }
  return { at: Date.now(), trading };
}

async function getInstruments(): Promise<Instruments | null> {
  if (instruments && Date.now() - instruments.at < INSTRUMENTS_TTL) return instruments;
  instrumentsPending ??= loadInstruments().finally(() => { instrumentsPending = null; });
  try { instruments = await instrumentsPending; } catch { /* keep the previous copy, if any */ }
  return instruments;
}

async function loadTickers(): Promise<RadarRow[]> {
  const [r, inst] = await Promise.all([getJson("/v5/market/tickers?category=linear"), getInstruments()]);
  const rows: RadarRow[] = [];
  for (const t of (r.list ?? []) as Record<string, unknown>[]) {
    const sym = String(t.symbol ?? "");
    if (inst && !inst.trading.has(sym)) continue;
    const row = toRadarRow(t, inst?.trading.get(sym));
    if (row) rows.push(row);
  }
  rows.sort((a, b) => b.turnover24h - a.turnover24h);
  return rows;
}

/** All tradable USDT perpetuals, sorted by 24h turnover. Serves the last good copy on errors. */
export async function getUniverse(): Promise<{ rows: RadarRow[]; fetchedAt: number; stale: boolean }> {
  if (tickers && Date.now() - tickers.at < TICKERS_TTL) return { rows: tickers.rows, fetchedAt: tickers.at, stale: false };
  tickersPending ??= loadTickers().finally(() => { tickersPending = null; });
  try {
    const rows = await tickersPending;
    tickers = { at: Date.now(), rows };
    return { rows, fetchedAt: tickers.at, stale: false };
  } catch (e) {
    if (tickers) return { rows: tickers.rows, fetchedAt: tickers.at, stale: true };
    throw e;
  }
}

/** True when the symbol is a currently trading USDT perpetual (falls back to shape check if Bybit is down). */
export async function isListedPerp(symbol: string): Promise<boolean> {
  const inst = await getInstruments();
  if (inst) return inst.trading.has(symbol);
  return /^[A-Z0-9]{2,24}USDT$/.test(symbol);
}
