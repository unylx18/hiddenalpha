import { createClient } from "@/lib/supabase/server";
import { accessFromSubscription, type AccessState, type SubscriptionRow } from "@/lib/billing/plans";

export type Account = {
  userId: string;
  email: string;
  displayName: string | null;
  onboarded: boolean;
  subscription: SubscriptionRow | null;
  access: AccessState;
  /** The analyst (Hidden Alpha team). UI hint only; the database enforces it with ha_is_admin(). */
  isAdmin: boolean;
};

/** Server-only: the signed-in user's profile and plan, or null for guests. */
export async function getAccount(): Promise<Account | null> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: profile }, { data: subscription }, { data: admin }] = await Promise.all([
    supabase.from("profiles").select("display_name,onboarded_at").eq("id", user.id).maybeSingle(),
    supabase.from("subscriptions").select("plan,status,trial_ends_at,current_period_end").eq("user_id", user.id).maybeSingle(),
    supabase.rpc("ha_is_admin"),
  ]);
  const sub = (subscription as SubscriptionRow | null) ?? null;
  return {
    userId: user.id,
    email: user.email ?? "",
    displayName: (profile?.display_name as string | null) ?? null,
    onboarded: Boolean(profile?.onboarded_at),
    subscription: sub,
    access: accessFromSubscription(sub),
    isAdmin: admin === true,
  };
}

/** Fields safe to hand to client components. */
export type AccountSummary = Pick<Account, "userId" | "email" | "displayName" | "access" | "isAdmin">;
export const summarize = (a: Account): AccountSummary => ({ userId: a.userId, email: a.email, displayName: a.displayName, access: a.access, isAdmin: a.isAdmin });
