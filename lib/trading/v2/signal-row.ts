/**
 * What a signal row shows while it is open. The stop column is the live stop
 * (`current_stop`), not the stop the signal was published with.
 */

export type StopPhase = "initial" | "breakeven" | "trailing";

export function stopPhaseLabel(phase: string | null | undefined): "SL awal" | "Breakeven" | "Trailing profit" {
  if (phase === "breakeven") return "Breakeven";
  if (phase === "trailing") return "Trailing profit";
  return "SL awal";
}

/** Protective stop the row should print. Trend's exitLevel is the daily channel, not this stop. */
export function liveStop(s: { stop: number; currentStop?: number | null; exitLevel?: number | null; engine?: string }): number {
  if (s.currentStop != null && Number.isFinite(s.currentStop)) return s.currentStop;
  if (s.engine === "swing-4h" && s.exitLevel != null && Number.isFinite(s.exitLevel)) return s.exitLevel;
  return s.stop;
}

/** Mark-to-market R against the initial stop. After a partial, half is locked at the partial price. */
export function markR(s: {
  side: "LONG" | "SHORT";
  entry: number;
  stop: number;
  partialPrice?: number | null;
  partialFraction?: number | null;
}, price: number): number | null {
  if (!(price > 0) || !(s.entry > 0)) return null;
  const risk = Math.abs(s.entry - s.stop);
  if (!(risk > 0)) return null;
  const dir = s.side === "LONG" ? 1 : -1;
  const at = (px: number) => (dir * (px - s.entry)) / risk;
  if (s.partialPrice == null) return at(price);
  const f = s.partialFraction == null ? 0.5 : Math.min(1, Math.max(0, s.partialFraction));
  return f * at(s.partialPrice) + (1 - f) * at(price);
}

const H4 = 4 * 3_600_000;
const M15 = 15 * 60_000;
const DAY = 24 * 3_600_000;

/** Next candle close for the category, in WIB, plus the live-watch note. */
export function nextCandleLabel(category: "all" | "swing-4h" | "intraday-15m" | "trend-d1", now: number): string {
  const bar = category === "swing-4h" ? H4 : category === "intraday-15m" ? M15 : category === "trend-d1" ? DAY : H4;
  const name = category === "swing-4h" ? "4 jam" : category === "intraday-15m" ? "15 menit" : category === "trend-d1" ? "harian" : "4 jam";
  const next = Math.floor(now / bar) * bar + bar;
  const clock = new Date(next).toLocaleTimeString("en-GB", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hour12: false });
  return `Live · candle ${name} berikutnya ${clock} WIB`;
}

/** Engines that close half the position at +1.5R (TP1) and trail the rest (TP2). */
const TP1_R: Record<string, number> = { "swing-4h": 1.5, "intraday-15m": 1.5, "gold-swing-4h": 1.5, "gold-trend-d1": 1.5 };
/** TP1 price for engines with a partial take-profit, from the entry and the initial stop. Null otherwise. */
export function tp1Level(s: { engine: string; side: "LONG" | "SHORT"; entry: number; stop: number }): number | null {
  const r = TP1_R[s.engine];
  if (!r || !(s.entry > 0) || !(s.stop > 0)) return null;
  return s.entry + (s.side === "LONG" ? 1 : -1) * r * Math.abs(s.entry - s.stop);
}
