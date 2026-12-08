import type { Metadata } from "next";
import SignalDetail from "@/components/v2/signal-detail";
import { getAccount } from "@/lib/auth/account";
import { dictionary } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const account = await getAccount();
  return { title: dictionary[account?.locale ?? await getLocale()].signal.detailTitle };
}

export default async function SignalDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SignalDetail id={id}/>;
}
