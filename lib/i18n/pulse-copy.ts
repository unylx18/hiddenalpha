import type { MarketPulse } from "../trading/v2/market-pulse.ts";
import { dictionary } from "./dictionary.ts";
import type { Locale } from "./locale.ts";

const pct = (v: number, d = 1) => `${v > 0 ? "+" : ""}${v.toFixed(d)}%`;

/** Locale copy for the radar breadth card. Keeps the Indonesian sentences that marketPulse used to bake in. */
export function pulseHeadline(locale: Locale, mood: MarketPulse["mood"]): string {
  return dictionary[locale].radar.headline[mood];
}

export function pulseDetail(locale: Locale, pulse: Pick<MarketPulse, "breadth" | "pairs" | "btcChange" | "avgFunding8h" | "extremeFunding">): string {
  const t = dictionary[locale].radar;
  const parts: string[] = [t.breadthLine(Math.round(pulse.breadth * 100), pulse.pairs)];
  if (pulse.btcChange !== null) parts.push(t.btcChange(pct(pulse.btcChange)));
  if (pulse.avgFunding8h !== null) {
    const f = pulse.avgFunding8h * 100;
    const text = f.toFixed(3);
    parts.push(f > 0.02 ? t.fundingLong(text) : f < -0.005 ? t.fundingShort(text) : t.fundingNeutral(text));
  }
  if (pulse.extremeFunding) parts.push(t.fundingExtremeCount(pulse.extremeFunding));
  return parts.join(" · ");
}
