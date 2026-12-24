/** VIP / VVIP rules shared by the UI. The database enforces the same rules with RLS. */
import type { Membership } from "./plans.ts";

export type SignalTier = "vip" | "vvip";
export type Need = "free" | "vip" | "vvip";

/**
 * Default tier per engine (used only when a row has no tier). The database tags each
 * signal: most Swing 4J / Trend Harian are VVIP (about 1 in 3 also open to VIP), and
 * about 1 in 4 Intraday signals is VVIP-only.
 */
export const VVIP_ENGINES = ["swing-4h", "trend-d1"] as const;
export const signalTier = (engine: string | null | undefined): SignalTier =>
  (VVIP_ENGINES as readonly string[]).includes(engine ?? "") ? "vvip" : "vip";

/** What each app page needs. Radar and the Signals page (results + locked previews) stay open to every account. */
const PAGE_NEEDS: [string, Need][] = [
  ["/radar", "free"],
  ["/signals", "free"],
  ["/calendar", "free"],
  ["/news", "free"],
  ["/guide", "free"],
  ["/gold", "vip"],
  ["/analyst", "vvip"],
  ["/terminal", "vip"],
  ["/outlook", "vip"],
  ["/course", "vip"],
  ["/risk", "vip"],
  ["/journal", "vip"],
  ["/portfolio", "vip"],
];
export function needForPath(path: string): Need {
  const hit = PAGE_NEEDS.find(([base]) => path === base || path.startsWith(base + "/"));
  return hit ? hit[1] : "vip";
}
export function allows(membership: Membership, need: Need): boolean {
  if (need === "free") return true;
  if (need === "vip") return membership === "vip" || membership === "vvip";
  return membership === "vvip";
}
export const canReadSignal = (membership: Membership, tier: SignalTier) => allows(membership, tier);

export type FeatureRow = { id: string; vip: boolean | "partial"; vvip: true };
/** Feature comparison for the pricing and billing pages (labels live in the dictionary). */
export const FEATURE_ROWS: FeatureRow[] = [
  { id: "radar", vip: true, vvip: true },
  { id: "terminal", vip: true, vvip: true },
  { id: "intraday", vip: true, vvip: true },
  { id: "vvipSignals", vip: false, vvip: true },
  { id: "push", vip: true, vvip: true },
  { id: "outlook", vip: "partial", vvip: true },
  { id: "course", vip: "partial", vvip: true },
  { id: "analyst", vip: false, vvip: true },
  { id: "community", vip: false, vvip: true },
];
