import type { Metadata } from "next";
import MarketRadar from "@/components/v2/market-radar";
import { getAccount } from "@/lib/auth/account";
import { telegramAlertsEnabled } from "@/lib/telegram/enabled";
import { dictionary } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const account = await getAccount();
  const t = dictionary[account?.locale ?? await getLocale()].radar;
  return { title: t.title, description: t.metaDescription };
}

export default function RadarPage() {
  return <MarketRadar telegramEnabled={telegramAlertsEnabled()}/>;
}
