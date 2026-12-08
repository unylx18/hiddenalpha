import type { SubscriptionRow } from "@/lib/billing/plans";

/**
 * A signup that stored trial_ends_at at account creation (the old
 * "ineligible mailbox" branch used now()) instead of creation + 7 days.
 * Six hours is far inside a real 7-day trial and wide enough for clock skew
 * between auth.users.created_at and the trigger's now().
 */
export const TRIAL_STAMP_WINDOW_MS = 6 * 60 * 60 * 1000;

/** Call ha_ensure_trial when this row cannot be a healthy paid or live trial. */
export function shouldEnsureTrial(sub: SubscriptionRow | null): boolean {
  if (!sub) return true;
  if (sub.plan !== "trial") return false;
  if (sub.current_period_end) return false;
  return sub.status === "trialing" || sub.status === "expired";
}

/** Mirrors the repair predicate in the trial migration. */
export function isZeroedSignupTrial(sub: SubscriptionRow, createdAtIso: string): boolean {
  if (!shouldEnsureTrial(sub) || !sub) return false;
  if (!sub.trial_ends_at) return true;
  const end = Date.parse(sub.trial_ends_at);
  const created = Date.parse(createdAtIso);
  if (!Number.isFinite(end) || !Number.isFinite(created)) return false;
  return end <= created + TRIAL_STAMP_WINDOW_MS;
}
