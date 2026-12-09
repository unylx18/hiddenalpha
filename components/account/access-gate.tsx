"use client";

import { usePathname } from "next/navigation";
import { useAccount } from "./account-context";
import UpgradeWall from "./upgrade-wall";
import { allows, needForPath } from "@/lib/billing/tiers";

/**
 * UI gate per page: Radar and Signals are open to every account; other pages need VIP,
 * the Analyst page needs VVIP. Data is still protected by RLS and the proxy.
 */
export default function AccessGate({ children }: { children: React.ReactNode }) {
  const account = useAccount();
  const path = usePathname();
  if (!account || account.isAdmin) return <>{children}</>;
  const need = needForPath(path);
  if (allows(account.membership, need)) return <>{children}</>;
  return <UpgradeWall need={need === "vvip" ? "vvip" : "vip"}/>;
}
