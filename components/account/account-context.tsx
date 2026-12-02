"use client";

import { createContext, useContext } from "react";
import type { AccountSummary } from "@/lib/auth/account";

const AccountContext = createContext<AccountSummary | null>(null);

export function AccountProvider({ account, children }: { account: AccountSummary; children: React.ReactNode }) {
  return <AccountContext.Provider value={account}>{children}</AccountContext.Provider>;
}

/** The signed-in account inside the app, or null on public pages. */
export function useAccount() {
  return useContext(AccountContext);
}
