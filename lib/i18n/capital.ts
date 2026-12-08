import { JOURNEY } from "../trading/v2/stake.ts";
import { localeTag, type Locale } from "./locale.ts";

/** Whole-dollar label for the public simulated account, from JOURNEY.start. */
export function formatJourneyCapital(locale: Locale, amount: number = JOURNEY.start): string {
  return "$" + Math.round(amount).toLocaleString(localeTag(locale));
}

/** Short label used next to the equity figure: "$30rb" / "$30k". */
export function formatJourneyCompact(locale: Locale, amount: number = JOURNEY.start): string {
  const rounded = Math.round(amount);
  if (rounded >= 1_000_000) {
    const n = (rounded / 1_000_000).toLocaleString(localeTag(locale), { maximumFractionDigits: 1 });
    return locale === "id" ? `$${n}jt` : `$${n}m`;
  }
  if (rounded >= 1_000) {
    const n = (rounded / 1_000).toLocaleString(localeTag(locale), { maximumFractionDigits: 1 });
    return locale === "id" ? `$${n}rb` : `$${n}k`;
  }
  return `$${rounded.toLocaleString(localeTag(locale))}`;
}

export function formatJourneyRisk(locale: Locale, riskPct: number = JOURNEY.riskPct): string {
  return riskPct.toLocaleString(localeTag(locale), { maximumFractionDigits: 2 });
}
