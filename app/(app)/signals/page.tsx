import type { Metadata } from "next";
import SignalFeedTable from "@/components/v2/signal-feed-table";
import { getAccount } from "@/lib/auth/account";
import { dictionary } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const account = await getAccount();
  const t = dictionary[account?.locale ?? await getLocale()].signal;
  return { title: t.title, description: t.metaDescription };
}

export default function SignalsPage() {
  return <SignalFeedTable/>;
}
