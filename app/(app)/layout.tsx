import { redirect } from "next/navigation";
import { getAccount, summarize } from "@/lib/auth/account";
import { AccountProvider } from "@/components/account/account-context";
import { ExpiryBanner } from "@/components/account/trial-banner";
import { LocaleBridge } from "@/components/i18n/provider";
import Splash from "@/components/splash/splash";
import AppShell from "@/components/v2/app-shell";
import AccessGate from "@/components/account/access-gate";
import TrialClaimer from "@/components/account/trial-claimer";
import ReferralCatchup from "@/components/account/referral-catchup";
import { getLocale } from "@/lib/i18n/server";

/**
 * Every app page needs a signed-in user who finished onboarding. Radar and the
 * signal results stay open without a plan; AccessGate locks the rest per page
 * (VIP / VVIP). The proxy already sends guests to /login.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const account = await getAccount();
  if (!account) redirect("/login");
  if (!account.onboarded) redirect("/onboarding");
  const locale = account.locale ?? await getLocale();
  return <AccountProvider account={summarize(account)}>
    <Splash/>
    <LocaleBridge locale={locale}/>
    <ReferralCatchup/>
    {account.trialClaimable ? <TrialClaimer/> : <ExpiryBanner access={account.access}/>}
    <AppShell><AccessGate>{children}</AccessGate></AppShell>
  </AccountProvider>;
}
