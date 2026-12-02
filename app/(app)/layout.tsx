import { redirect } from "next/navigation";
import { getAccount, summarize } from "@/lib/auth/account";
import { AccountProvider } from "@/components/account/account-context";
import { ExpiryBanner } from "@/components/account/trial-banner";
import AppShell from "@/components/v2/app-shell";

/**
 * Every app page needs a signed-in user who finished onboarding and has an
 * active trial or plan. The proxy already sends guests to /login.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const account = await getAccount();
  if (!account) redirect("/login");
  if (!account.onboarded) redirect("/onboarding");
  if (!account.access.hasAccess) redirect("/billing?reason=expired");
  return <AccountProvider account={summarize(account)}><ExpiryBanner access={account.access}/><AppShell>{children}</AppShell></AccountProvider>;
}
