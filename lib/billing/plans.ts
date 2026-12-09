/**
 * Subscription plans. Prices are in whole Rupiah (IDR has no minor unit).
 * The database (ha_private.plan_price) is the source of truth for orders;
 * scripts/plans-sync.test.mjs checks that these numbers match it.
 */
export type PlanId = "monthly" | "yearly" | "vvip_monthly" | "vvip_yearly";
export type MembershipTier = "vip" | "vvip";

export type Plan = {
  id: PlanId;
  name: string;
  tier: MembershipTier;
  priceIdr: number;
  months: number;
  /** Short line under the price. */
  note: string;
};

/** The free trial: VIP access for this many hours, once per person. */
export const TRIAL_HOURS = 6;
/** Kept for older imports; the trial is now measured in hours. */
export const TRIAL_DAYS = 0;
export const trialLength = (locale: "id" | "en") => locale === "id" ? `${TRIAL_HOURS} jam` : `${TRIAL_HOURS} hours`;

export const PLANS: Record<PlanId, Plan> = {
  monthly: { id: "monthly", name: "VIP Bulanan", tier: "vip", priceIdr: 149_000, months: 1, note: "Bayar per bulan" },
  yearly: { id: "yearly", name: "VIP Tahunan", tier: "vip", priceIdr: 1_490_000, months: 12, note: "Gratis 2 bulan" },
  vvip_monthly: { id: "vvip_monthly", name: "VVIP Bulanan", tier: "vvip", priceIdr: 1_500_000, months: 1, note: "Bayar per bulan" },
  vvip_yearly: { id: "vvip_yearly", name: "VVIP Tahunan", tier: "vvip", priceIdr: 12_000_000, months: 12, note: "Hemat Rp6 juta" },
};
export const PLAN_IDS = Object.keys(PLANS) as PlanId[];
export const plansFor = (tier: MembershipTier) => PLAN_IDS.filter(id => PLANS[id].tier === tier).map(id => PLANS[id]);

export function isPlanId(value: unknown): value is PlanId {
  return typeof value === "string" && value in PLANS;
}
/** Xendit checkout only sells VIP (kept for when online payment returns). */
export function isVipPlanId(value: unknown): value is "monthly" | "yearly" {
  return value === "monthly" || value === "yearly";
}

export function formatIdr(amount: number): string {
  return "Rp" + amount.toLocaleString("id-ID");
}

export type SubscriptionRow = {
  plan: "trial" | PlanId | "lifetime";
  status: "trialing" | "active" | "expired" | "canceled";
  trial_ends_at: string | null;
  current_period_end: string | null;
  vvip_until?: string | null;
};

/** "lifetime" comes only from a premium code (never sold through checkout). */
export type Tier = "trial" | PlanId | "lifetime" | "none";

export function tierLabel(tier: Tier): string {
  if (tier === "trial") return "Trial gratis";
  if (tier === "lifetime") return "VIP Permanen";
  if (tier === "none") return "Tidak ada paket aktif";
  return PLANS[tier].name;
}

export type AccessState = {
  hasAccess: boolean;
  /** "trial" while trialing, the paid plan while active, "none" otherwise. */
  tier: Tier;
  /** When access ends (trial end or paid period end), ISO string. */
  endsAt: string | null;
  daysLeft: number | null;
  /** Whole hours left (rounded up); useful for the short trial. */
  hoursLeft?: number | null;
};

/** Mirrors public.ha_has_access() so the UI and the database agree. */
export function accessFromSubscription(sub: SubscriptionRow | null, now = Date.now()): AccessState {
  if (!sub) return { hasAccess: false, tier: "none", endsAt: null, daysLeft: null };
  const trialEnd = sub.trial_ends_at ? Date.parse(sub.trial_ends_at) : NaN;
  const paidEnd = sub.current_period_end ? Date.parse(sub.current_period_end) : NaN;
  const days = (end: number) => Math.max(0, Math.ceil((end - now) / 86_400_000));
  if (sub.status === "active" && paidEnd > now && sub.plan !== "trial") {
    if (sub.plan === "lifetime") return { hasAccess: true, tier: "lifetime", endsAt: null, daysLeft: null };
    return { hasAccess: true, tier: sub.plan, endsAt: sub.current_period_end, daysLeft: days(paidEnd) };
  }
  if (sub.status === "trialing" && trialEnd > now) {
    return { hasAccess: true, tier: "trial", endsAt: sub.trial_ends_at, daysLeft: days(trialEnd), hoursLeft: Math.max(0, Math.ceil((trialEnd - now) / 3_600_000)) };
  }
  return { hasAccess: false, tier: "none", endsAt: sub.current_period_end ?? sub.trial_ends_at, daysLeft: 0 };
}

/** Membership is distinct from billing interval. Trial has VIP features unless the admin grants VVIP. */
export type Membership = "vip" | "vvip" | "none";
export function membershipFromSubscription(sub: SubscriptionRow | null, now = Date.now()): Membership {
  const access = accessFromSubscription(sub, now);
  if (!access.hasAccess) return "none";
  if (sub?.vvip_until && Date.parse(sub.vvip_until) > now) return "vvip";
  return "vip";
}

/** A signed-in account that has never had a trial or a plan: it may claim the trial once. */
export function trialClaimable(sub: SubscriptionRow | null): boolean {
  if (!sub) return true;
  return sub.plan === "trial" && !sub.trial_ends_at && !sub.current_period_end && sub.status !== "active" && sub.status !== "trialing";
}
