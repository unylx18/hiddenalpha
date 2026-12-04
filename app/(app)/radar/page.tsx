import type { Metadata } from "next";
import MarketRadar from "@/components/v2/market-radar";
import { telegramAlertsEnabled } from "@/lib/telegram/enabled";

export const metadata: Metadata = {
  title: "Radar Pasar",
  description: "Ratusan pasar crypto futures dalam satu layar: heatmap, top movers, funding dan open interest.",
};

export default function RadarPage() {
  return <MarketRadar telegramEnabled={telegramAlertsEnabled()}/>;
}
