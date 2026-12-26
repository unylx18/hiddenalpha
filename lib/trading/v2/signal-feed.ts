import { SWING_LIVE_UNIVERSE } from "./universe.ts";
/** Shared types and mapping for the public signal feed (server and client). */
import { isClosedStatus } from "./closed-trade.ts";
import type { SignalStatus } from "./signal-lifecycle";
import { signalTier, type SignalTier } from "../../billing/tiers.ts";

export type SignalRow = {
  id: string;
  symbol: string;
  timeframe: string;
  side: "LONG" | "SHORT";
  entry: number | string;
  stop: number | string;
  take_profit: number | string | null;
  take_profit_2: number | string | null;
  leverage: number;
  confidence: number;
  status: SignalStatus;
  signal_at: string;
  filled_at: string | null;
  closed_at: string | null;
  exit_price: number | string | null;
  result_r: number | string | null;
  result_pct: number | string | null;
  ambiguous: boolean;
  source: "live" | "replay";
  valid_until?: string | null;
  engine?: string;
  exit_level?: number | string | null;
  exit_reason?: string | null;
  current_stop?: number | string | null;
  stop_phase?: string | null;
  stop_updated_at?: string | null;
  partial_price?: number | string | null;
  partial_fraction?: number | string | null;
  partial_at?: string | null;
  events?: unknown;
  cancel_reason?: string | null;
  reasons?: unknown;
  tier?: "vip" | "vvip" | null;
};

/** Headline engine (longest-tested). Every engine in LIVE_ENGINES publishes to customers. */
export const ACTIVE_ENGINE = "trend-d1";
export const CRYPTO_ENGINES = ["trend-d1", "swing-4h", "intraday-15m"] as const;
/** Gold (Bybit XAUUSDT) engines, published by the gold-lab Edge Function. Result R is before costs. */
export const GOLD_ENGINES = ["gold-scalp-5m", "gold-scalp-15m", "gold-grid", "gold-ny-5m", "gold-swing-4h", "gold-trend-d1"] as const;
export const LIVE_ENGINES = [...CRYPTO_ENGINES, ...GOLD_ENGINES] as const;
/** Engines that stopped publishing (10 Dec 2026: lost money in the 6-month replay). Their history stays visible. */
export const RETIRED_ENGINES = ["intraday-15m", "gold-scalp-5m", "gold-scalp-15m"] as const;
export const isRetiredEngine = (e: string) => (RETIRED_ENGINES as readonly string[]).includes(e);
/** Engines still publishing new signals, per market. */
export const ACTIVE_CRYPTO_ENGINES = CRYPTO_ENGINES.filter(e => !isRetiredEngine(e));
export const ACTIVE_GOLD_ENGINES = GOLD_ENGINES.filter(e => !isRetiredEngine(e));
export const isGoldEngine = (e: string) => (GOLD_ENGINES as readonly string[]).includes(e);
export const isCryptoEngine = (e: string) => (CRYPTO_ENGINES as readonly string[]).includes(e);
export type EngineInfo = { name: string; short: string; tf: string; perDay: string; style: string; retired?: string };
export const ENGINES: Record<string, EngineInfo> = {
  "trend-d1": { name: "Trend Harian", short: "Trend", tf: "1D", perDay: "± 1–2 / minggu", style: "Ikut tren besar, ditahan berhari-hari sampai tren patah." },
  "scalp-30m": { name: "Scalp 30m", short: "Scalp", tf: "30m", perDay: "± 10–15 / hari", style: "Pantulan cepat di candle 30 menit: wick + volume di ujung range, atau RSI(2) ekstrem searah tren 4 jam. Target 1R/3R, maksimal 24 jam." },
  "swing-4h": { name: "Swing 4 Jam", short: "Swing", tf: "4J", perDay: "± 1–2 / hari", style: "Breakout 4 jam, stop awal lebar (3× ATR), lalu ikut bergerak (trailing) saat harga jalan." },
  "intraday-15m": { name: "Intraday 15m", short: "Intraday", tf: "15m", perDay: "± 5–10 / hari", style: "Entry limit saat harga balik ke VWAP, target 2× risiko, selesai dalam jam." },
  "gold-scalp-5m": { name: "Gold Scalp 5m", short: "Gold Scalp", tf: "5m", perDay: "± 5 / hari", style: "XAU: beli turun sesaat searah tren 1 jam, entry limit, target 0,25R." },
  "gold-scalp-15m": { name: "Gold Scalp 15m", short: "Gold Scalp", tf: "15m", perDay: "± 2–3 / hari", style: "XAU: beli turun sesaat searah tren 4 jam, entry limit, target 0,25R." },
  "gold-grid": { name: "Gold Grid", short: "Gold Grid", tf: "15m", perDay: "± 3 / hari", style: "XAU: 3 tahap averaging (lot 1-1-2), target kecil di atas harga rata-rata, hard stop." },
  "gold-ny-5m": { name: "Gold NY 5m", short: "Gold NY", tf: "5m", perDay: "± 2 / minggu", style: "XAU sesi New York: pantulan EMA20 searah tren 1 jam dan 4 jam, target 1,5R." },
  "gold-swing-4h": { name: "Gold Swing 4 Jam", short: "Gold Swing", tf: "4J", perDay: "± 1 / minggu", style: "XAU: breakout 20 candle 4 jam searah EMA50/200, trailing stop." },
  "gold-trend-d1": { name: "Gold Trend Harian", short: "Gold Trend", tf: "1D", perDay: "± 1 / bulan", style: "XAU: momentum 20 hari, trailing stop, ditahan berhari-hari." },
  "alpha-v1": { name: "Alpha v1 (1 jam)", short: "Alpha v1", tf: "1J", perDay: "-", style: "Engine lama, sudah pensiun.", retired: "2026-12-03" },
};
/** Coins the Swing 4J engine scans (90 pairs since 11 Dec 2026; see universe.ts). */
export const SIGNAL_UNIVERSE: readonly string[] = SWING_LIVE_UNIVERSE;
export const isLiveEngine = (e: string) => (LIVE_ENGINES as readonly string[]).includes(e);

/** How long a published signal stays actionable (enforced in the database). */
export const SIGNAL_VALID_MINUTES = 60;

export type FeedSignal = {
  id: string;
  symbol: string;
  timeframe: string;
  side: "LONG" | "SHORT";
  entry: number;
  stop: number;
  /** Fixed target, or null for trailing-exit engines. */
  takeProfit: number | null;
  leverage: number;
  confidence: number;
  status: SignalStatus;
  signalAt: string;
  filledAt: string | null;
  closedAt: string | null;
  exitPrice: number | null;
  resultR: number | null;
  resultPct: number | null;
  ambiguous: boolean;
  source: "live" | "replay";
  /** Entry must be reached before this time, otherwise the signal expires. */
  validUntil: string | null;
  /** Subscribers who marked that they are taking this trade. */
  followers: number;
  /** Whether the current user follows it. */
  following: boolean;
  engine: string;
  /** Trailing exit level (trend engine): a daily close beyond it ends the trade. */
  exitLevel: number | null;
  exitReason: string | null;
  /** Live protective stop. Null on rows written before exit management. */
  currentStop: number | null;
  stopPhase: string | null;
  stopUpdatedAt: string | null;
  partialPrice: number | null;
  partialFraction: number | null;
  /** When TP1 (the partial) filled. Null on rows from before 11 Dec 2026 and when TP1 never filled. */
  partialAt: string | null;
  /** Gold Grid: planned stage levels and each stage fill (with the new average and target). */
  events: SignalEvent[];
  /** Why a pending signal was cancelled. Null on older rows and on fills. */
  cancelReason: string | null;
  /** Why the engine fired (plain sentences). */
  reasons: string[];
  /** Who can open it. VVIP opens everything; VIP opens signals tagged "vip" (most Intraday, some Swing/Trend). */
  tier: SignalTier;
};

/** A live signal the viewer cannot open. Pair, side, time and a rounded R multiple are visible. Prices are not. */
export type SignalTeaser = {
  id: string;
  tier: SignalTier;
  engine: string;
  timeframe: string;
  signalAt: string;
  status: SignalStatus;
  symbol: string;
  side: "LONG" | "SHORT";
  rr: number | null;
};
export type TopWin = { id: string; symbol: string; timeframe: string; side: "LONG" | "SHORT"; engine: string; tier: SignalTier; signalAt: string; closedAt: string; resultR: number; resultPct: number | null };
export type TierStat = { tier: SignalTier; closed: number; wins: number; netR: number; openNow: number };

const num = (v: number | string | null) => (v === null || v === undefined ? null : Number(v));

export type SignalEvent =
  | { type: "grid_level"; stage: number; price: number; units: number }
  | { type: "grid_fill"; stage: number; at: string; price: number; units: number; avg: number; tp: number };

/** Keep only well-formed events; anything else in the column is ignored. */
export function parseEvents(raw: unknown): SignalEvent[] {
  if (!Array.isArray(raw)) return [];
  const out: SignalEvent[] = [];
  for (const e of raw) {
    if (!e || typeof e !== "object") continue;
    const x = e as Record<string, unknown>, stage = Number(x.stage), price = Number(x.price), units = Number(x.units);
    if (!Number.isFinite(stage) || !(price > 0) || !Number.isFinite(units)) continue;
    if (x.type === "grid_level") out.push({ type: "grid_level", stage, price, units });
    else if (x.type === "grid_fill" && typeof x.at === "string" && Number(x.avg) > 0 && Number(x.tp) > 0)
      out.push({ type: "grid_fill", stage, at: x.at, price, units, avg: Number(x.avg), tp: Number(x.tp) });
  }
  return out;
}

export function toFeedSignal(r: SignalRow): FeedSignal {
  return {
    id: r.id, symbol: r.symbol, timeframe: r.timeframe, side: r.side,
    entry: Number(r.entry), stop: Number(r.stop), takeProfit: num(r.take_profit),
    leverage: r.leverage, confidence: r.confidence, status: r.status,
    signalAt: r.signal_at, filledAt: r.filled_at, closedAt: r.closed_at,
    exitPrice: num(r.exit_price), resultR: num(r.result_r), resultPct: num(r.result_pct),
    ambiguous: r.ambiguous, source: r.source, validUntil: r.valid_until ?? null,
    followers: 0, following: false,
    engine: r.engine ?? "alpha-v1", exitLevel: num(r.exit_level ?? null), exitReason: r.exit_reason ?? null,
    currentStop: num(r.current_stop ?? null), stopPhase: r.stop_phase ?? null, stopUpdatedAt: r.stop_updated_at ?? null,
    partialPrice: num(r.partial_price ?? null), partialFraction: num(r.partial_fraction ?? null),
    partialAt: r.partial_at ?? null, events: parseEvents(r.events),
    cancelReason: r.cancel_reason ?? null,
    reasons: Array.isArray(r.reasons) ? r.reasons.filter((x): x is string => typeof x === "string") : [],
    tier: r.tier === "vip" || r.tier === "vvip" ? r.tier : signalTier(r.engine),
  };
}

export type FeedStats = { closed: number; wins: number; losses: number; winRate: number | null; totalR: number; active: number };

export function feedStats(items: readonly FeedSignal[]): FeedStats {
  const closed = items.filter(s => isClosedStatus(s.status));
  const wins = closed.filter(s => (s.resultR ?? 0) > 0).length;
  const losses = closed.length - wins;
  return {
    closed: closed.length, wins, losses,
    winRate: closed.length ? Math.round((wins / closed.length) * 100) : null,
    totalR: Number(closed.reduce((sum, s) => sum + (s.resultR ?? 0), 0).toFixed(2)),
    active: items.filter(s => s.status === "PENDING" || s.status === "OPEN").length,
  };
}

/** Clock time in WIB (Asia/Jakarta), e.g. "14:32". */
export function wibTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" });
}

/** Minutes left before a pending signal expires (0 when already past). */
export function minutesLeft(validUntil: string | null, now: number): number | null {
  if (!validUntil) return null;
  return Math.max(0, Math.ceil((Date.parse(validUntil) - now) / 60_000));
}

/** Never suggest more than this; sizing comes from risk, not from a leverage number. */
export const MAX_LEVERAGE = 5;
/** Distance from entry to stop, in percent of entry. */
export function stopDistancePct(s: { entry: number; stop: number }): number {
  return s.entry > 0 ? (Math.abs(s.entry - s.stop) / s.entry) * 100 : 0;
}
/**
 * Position size (as a multiple of account equity) so that hitting the stop loses `riskPct`
 * of equity. 1% risk with a 0.5% stop -> 2x equity notional.
 */
export function sizeForRisk(s: { entry: number; stop: number }, riskPct = 1): number {
  const d = stopDistancePct(s);
  return d > 0 ? riskPct / d : 0;
}
/** Leverage needed for that size, capped at MAX_LEVERAGE (null when the size needs more). */
export function leverageForRisk(s: { entry: number; stop: number; symbol?: string }, riskPct = 1): number | null {
  const x = sizeForRisk(s, riskPct);
  if (!(x > 0)) return null;
  const lev = Math.max(1, Math.ceil(x));
  return lev <= maxLeverageFor(s.symbol) ? lev : null;
}
/** Gold stops are a few tenths of a percent, so XAUUSDT needs more leverage than crypto (Bybit allows 50x). */
export const GOLD_MAX_LEVERAGE = 50;
export const maxLeverageFor = (symbol?: string) => symbol === "XAUUSDT" ? GOLD_MAX_LEVERAGE : MAX_LEVERAGE;
/** "1,6× modal" style label. */
export function sizeLabel(s: { entry: number; stop: number }, riskPct = 1): string {
  return `${sizeForRisk(s, riskPct).toLocaleString("id-ID", { maximumFractionDigits: 1 })}× modal`;
}

export type Progress =
  | { kind: "pending"; distPct: number }
  | { kind: "target"; toward: "target" | "stop"; frac: number; movePct: number }
  | { kind: "trail"; movePct: number; lockedPct: number | null };

/**
 * Where a live signal stands at `price`.
 *  pending: how far price is from the entry (percent);
 *  target:  fraction of the way to the target (toward "target") or to the stop (toward "stop"), 0..1;
 *  trail:   open move in percent and the profit the trailing stop already locks in (if any).
 */
export function signalProgress(s: { side: "LONG" | "SHORT"; status: string; entry: number; stop: number; takeProfit: number | null; exitLevel: number | null }, price: number): Progress | null {
  if (!(price > 0) || !(s.entry > 0)) return null;
  const dir = s.side === "LONG" ? 1 : -1;
  const movePct = (dir * (price - s.entry) / s.entry) * 100;
  if (s.status === "PENDING") return { kind: "pending", distPct: Math.abs(price - s.entry) / s.entry * 100 };
  if (s.status !== "OPEN") return null;
  if (s.takeProfit !== null) {
    const toTarget = dir * (price - s.entry) / Math.abs(s.takeProfit - s.entry);
    const toStop = dir * (s.entry - price) / Math.abs(s.entry - s.stop);
    return toTarget >= 0
      ? { kind: "target", toward: "target", frac: Math.min(1, toTarget), movePct }
      : { kind: "target", toward: "stop", frac: Math.min(1, toStop), movePct };
  }
  const level = s.exitLevel ?? s.stop;
  const locked = (dir * (level - s.entry) / s.entry) * 100;
  return { kind: "trail", movePct, lockedPct: locked > 0 ? locked : null };
}
