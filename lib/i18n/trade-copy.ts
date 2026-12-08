import { missedPrice, type PendingSide } from "../trading/v2/pending-validity.ts";
import { ENGINES, sizeForRisk } from "../trading/v2/signal-feed.ts";
import { dictionary } from "./dictionary.ts";
import { localeTag, type Locale } from "./locale.ts";

const ENGINE_IDS = ["trend-d1", "swing-4h", "intraday-15m", "alpha-v1"] as const;
export type EngineId = (typeof ENGINE_IDS)[number];

export function isEngineId(id: string): id is EngineId {
  return (ENGINE_IDS as readonly string[]).includes(id);
}

/** Display copy for a signal engine. Falls back to the stored Indonesian record. */
export function engineCopy(locale: Locale, id: string) {
  if (isEngineId(id)) return dictionary[locale].engines[id];
  const stored = ENGINES[id];
  return stored ? { name: stored.name, short: stored.short, tf: stored.tf, perDay: stored.perDay, style: stored.style } : null;
}

export function cancelText(locale: Locale, reason: string | null | undefined): string {
  const t = dictionary[locale].trade;
  if (reason === "MISSED") return t.cancelMissed;
  if (reason === "SL_BEFORE_ENTRY") return t.cancelSl;
  if (reason === "EXPIRED") return t.cancelExpired;
  return t.cancelOther;
}

export function stopPhaseText(locale: Locale, phase: string | null | undefined): string {
  const t = dictionary[locale].trade;
  if (phase === "breakeven") return t.breakeven;
  if (phase === "trailing") return t.trailingProfit;
  return t.stopInitial;
}

/** Map the English API failure onto the active language. Unknown text is shown as-is. */
export function feedErrorText(locale: Locale, message: string): string {
  const s = dictionary[locale].signal;
  const m = message.toLowerCase();
  if (m.includes("not configured")) return s.feedUnconfigured;
  if (m.includes("unavailable") || m.includes("tidak tersedia")) return s.feedError;
  return message || s.feedError;
}

function priceText(v: number): string {
  const n = Math.abs(v);
  const d = n >= 1000 ? 1 : n >= 10 ? 2 : n >= 1 ? 4 : 6;
  return v.toFixed(d);
}

function wibClock(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(iso)).replace(":", ".");
}

export function pendingText(locale: Locale, input: {
  side: PendingSide;
  entry: number;
  stop: number;
  validUntil: string | null;
}): string {
  const miss = missedPrice(input.side, input.entry, input.stop);
  const low = Math.min(input.stop, miss);
  const high = Math.max(input.stop, miss);
  const when = input.validUntil ? wibClock(input.validUntil) : dictionary[locale].trade.deadline;
  return dictionary[locale].trade.pendingCancel(priceText(low), priceText(high), when);
}

export function sizeText(locale: Locale, s: { entry: number; stop: number }, riskPct = 1): string {
  const n = sizeForRisk(s, riskPct).toLocaleString(localeTag(locale), { maximumFractionDigits: 1 });
  return dictionary[locale].trade.timesCapital(n);
}

export function formatWhen(iso: string | null, locale: Locale): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(localeTag(locale), {
    timeZone: "Asia/Jakarta", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false,
  });
}

export function formatWhenLong(iso: string | null, locale: Locale): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(localeTag(locale), {
    timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  });
}

export function formatDate(iso: string | null, locale: Locale): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(localeTag(locale), { day: "numeric", month: "short", year: "numeric" });
}
