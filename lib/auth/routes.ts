/** Route rules shared by the proxy and server helpers (pure, unit tested). */

/** App pages that need a signed-in user. Which membership a page needs is in lib/billing/tiers.ts. */
export const APP_PATHS = ["/radar", "/terminal", "/signals", "/gold", "/calendar", "/news", "/outlook", "/analyst", "/course", "/risk", "/journal", "/portfolio", "/guide"] as const;
/** Pages that need a signed-in user but stay reachable without a plan. */
export const ACCOUNT_PATHS = ["/onboarding", "/billing", "/account", "/reset-password", "/admin"] as const;
/** Pages a signed-in user should skip. */
export const GUEST_ONLY_PATHS = ["/", "/login", "/signup"] as const;

const under = (path: string, base: string) => path === base || path.startsWith(base + "/");

export function isAppPath(path: string) { return APP_PATHS.some(p => under(path, p)); }
export function isAccountPath(path: string) { return ACCOUNT_PATHS.some(p => under(path, p)); }
export function isGuestOnlyPath(path: string) { return (GUEST_ONLY_PATHS as readonly string[]).includes(path); }

/** Product APIs that consume market data or paid content. */
export function isProtectedApi(path: string) {
  return under(path, "/api/v2") || path === "/api/billing/checkout" || path === "/api/trial/claim" || path === "/api/redeem";
}
/**
 * APIs that need an active trial or plan, not just a login. Market data (Radar)
 * and the signal feed (results + locked previews; RLS decides what is readable)
 * stay open to every signed-in account.
 */
export function isPaidApi(path: string) {
  return under(path, "/api/v2/analysis") || under(path, "/api/v2/forex");
}

/** Only allow same-site relative redirects such as "/signals?x=1". */
export function safeNext(value: string | null | undefined, fallback = "/radar"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  return value;
}
