/**
 * Subscription plans. Prices are in whole Rupiah (IDR has no minor unit) and are
 * the single source of truth for checkout, the webhook amount check and the UI.
 */
export type PlanId = "monthly" | "yearly";

export type Plan = {
  id: PlanId;
  name: string;
  priceIdr: number;
  months: number;
  /** Short line under the price. */
  note: string;
};

export const TRIAL_DAYS = 7;

export const PLANS: Record<PlanId, Plan> = {
  monthly: { id: "monthly", name: "VIP Monthly", priceIdr: 149_000, months: 1, note: "Billed every month" },
  yearly: { id: "yearly", name: "VIP Yearly", priceIdr: 1_490_000, months: 12, note: "2 months free vs monthly" },
};

export function isPlanId(value: unknown): value is PlanId {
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
    return { hasAccess: true, tier: "trial", endsAt: sub.trial_ends_at, daysLeft: days(trialEnd) };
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
