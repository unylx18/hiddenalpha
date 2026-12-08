import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAccount } from "@/lib/auth/account";
import OnboardingFlow from "@/components/account/onboarding-flow";
import { dictionary } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const account = await getAccount();
  const locale = account?.locale ?? await getLocale();
  return { title: dictionary[locale].onboarding.metaTitle };
}

export default async function OnboardingPage() {
  const account = await getAccount();
  if (!account) redirect("/login?next=/onboarding");
  if (account.onboarded) redirect("/radar");
  return <OnboardingFlow userId={account.userId} name={account.displayName} trialDaysLeft={account.access.daysLeft}/>;
}
