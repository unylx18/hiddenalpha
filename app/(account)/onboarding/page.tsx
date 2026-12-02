import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAccount } from "@/lib/auth/account";
import OnboardingFlow from "@/components/account/onboarding-flow";

export const metadata: Metadata = { title: "Set up your terminal" };

export default async function OnboardingPage() {
  const account = await getAccount();
  if (!account) redirect("/login?next=/onboarding");
  if (account.onboarded) redirect("/terminal");
  return <OnboardingFlow userId={account.userId} name={account.displayName} trialDaysLeft={account.access.daysLeft}/>;
}
