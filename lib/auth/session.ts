import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthCallbackPlan } from "./callback.ts";

/**
 * Grants the 7-day trial when the signup trigger missed it or stamped
 * trial_ends_at at creation. No-op until the migration is applied, and a
 * no-op for a real expired trial (the SQL predicate does not match).
 */
export async function ensureTrial(supabase: SupabaseClient): Promise<void> {
  const { error } = await supabase.rpc("ha_ensure_trial");
  if (!error) return;
  const missing = error.code === "PGRST202"
    || (/ha_ensure_trial/i.test(error.message) && /could not find|does not exist|schema cache/i.test(error.message));
  if (!missing) console.error("ha_ensure_trial failed", error.code);
}

export async function completeAuthPlan(
  supabase: SupabaseClient,
  plan: AuthCallbackPlan,
): Promise<{ ok: true; next: string } | { ok: false; reason: "link" | "oauth" }> {
  if (plan.kind === "fail") return { ok: false, reason: plan.reason };
  const { error } = plan.kind === "exchange"
    ? await supabase.auth.exchangeCodeForSession(plan.code)
    : await supabase.auth.verifyOtp({ type: plan.otpType, token_hash: plan.tokenHash });
  if (error) return { ok: false, reason: "link" };
  await ensureTrial(supabase);
  return { ok: true, next: plan.next };
}
