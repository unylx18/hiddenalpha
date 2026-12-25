/** Shared helpers for the one-time trial claim (pure, unit tested). */
export const TRIAL_RESULTS = ["granted", "no_invite", "already", "identity_used", "device_used", "ip_limit", "disposable", "unverified", "no_user", "failed"] as const;
export type TrialResult = (typeof TRIAL_RESULTS)[number];

/** VIP codes travel in links as /signup?kode=ALPHA3. Same shape as the coupon table accepts. */
export const VIP_CODE_KEY = "hiddenalpha:kode";
export function cleanVipCode(raw: unknown): string | null {
  const code = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  return /^[A-Z0-9-]{3,24}$/.test(code) ? code : null;
}

/** Days of VIP or VVIP a redeem result added, or null. */
export function redeemedDays(result: string): { tier: "VIP" | "VVIP"; days: number } | null {
  const m = /^redeemed_days_(vip|vvip)_(\d+)$/.exec(result);
  return m ? { tier: m[1].toUpperCase() as "VIP" | "VVIP", days: Number(m[2]) } : null;
}

/** Same shape the database accepts: 16–80 url-safe characters. */
export const isDeviceId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{16,80}$/.test(v);

/** First public client address from proxy headers (Vercel sets x-forwarded-for / x-real-ip). */
export function clientIp(h: { get(name: string): string | null }): string | null {
  const raw = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0] ?? "";
  const ip = raw.trim().slice(0, 64);
  if (!ip || !/^[0-9a-fA-F:.]+$/.test(ip)) return null;
  // Group IPv6 by /64 so one phone's rotating addresses count as one network.
  if (ip.includes(":")) return ip.split(":").slice(0, 4).join(":") + "::/64";
  return ip;
}

/** A random id kept in browser storage, so clearing cookies alone does not reset the trial. */
export function newDeviceId(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}
