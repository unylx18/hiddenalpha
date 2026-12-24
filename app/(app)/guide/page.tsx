import type { Metadata } from "next";
import GuideHome from "@/components/guide/guide-home";
import { getAccount } from "@/lib/auth/account";
import { dictionary } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const account = await getAccount();
  const t = dictionary[account?.locale ?? await getLocale()].learn;
  return { title: t.title, description: t.subtitle };
}

export default function GuidePage() {
  return <GuideHome/>;
}
