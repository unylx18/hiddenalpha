import { createClient } from "@/lib/supabase/server";
import { accessFromSubscription, membershipFromSubscription, trialClaimable, type Membership, type AccessState, type SubscriptionRow } from "@/lib/billing/plans";
import { parseLocale, type Locale } from "@/lib/i18n/locale";

export type Account = {
  userId: string;
  email: string;
  displayName: string | null;
  /** Null when the locale column is not deployed yet. Cookie is the fallback. */
  locale: Locale | null;
  onboarded: boolean;
  subscription: SubscriptionRow | null;
  access: AccessState;
  membership: Membership;
  vvipUntil: string | null;
  /** Never had a trial or plan: the app offers the one-time trial claim. */
  trialClaimable: boolean;
  /** The analyst (Hidden Alpha team). UI hint only; the database enforces it with ha_is_admin(). */
  isAdmin: boolean;
};

/** Server-only: the signed-in user's profile and plan, or null for guests. */
export async function getAccount(): Promise<Account | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: profile }, subscriptionResult, { data: admin }, localeResult] = await Promise.all([
    supabase.from("profiles").select("display_name,onboarded_at").eq("id", user.id).maybeSingle(),
    supabase.from("subscriptions").select("plan,status,trial_ends_at,current_period_end,vvip_until").eq("user_id", user.id).maybeSingle(),
    supabase.rpc("ha_is_admin"),
    supabase.from("profiles").select("locale").eq("id", user.id).maybeSingle(),
  ]);
  const sub = (subscriptionResult.data as SubscriptionRow | null) ?? null;
  const localeRow = localeResult.error ? null : localeResult.data as { locale?: unknown } | null;
  return {
    userId: user.id,
    email: user.email ?? "",
    displayName: (profile?.display_name as string | null) ?? null,
    locale: parseLocale(localeRow?.locale),
    onboarded: Boolean(profile?.onboarded_at),
    subscription: sub,
    access: accessFromSubscription(sub),
    membership: membershipFromSubscription(sub),
    vvipUntil: sub?.vvip_until ?? null,
    trialClaimable: trialClaimable(sub),
    isAdmin: admin === true,
  };
}

/** Fields safe to hand to client components. */
export type AccountSummary = Pick<Account, "userId" | "email" | "displayName" | "access" | "membership" | "isAdmin" | "trialClaimable">;
export const summarize = (a: Account): AccountSummary => ({ userId: a.userId, email: a.email, displayName: a.displayName, access: a.access, membership: a.membership, isAdmin: a.isAdmin, trialClaimable: a.trialClaimable });
