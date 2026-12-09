import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthCallbackPlan } from "./callback.ts";

export async function completeAuthPlan(
  supabase: SupabaseClient,
  plan: AuthCallbackPlan,
): Promise<{ ok: true; next: string } | { ok: false; reason: "link" | "oauth" }> {
  if (plan.kind === "fail") return { ok: false, reason: plan.reason };
  const { error } = plan.kind === "exchange"
    ? await supabase.auth.exchangeCodeForSession(plan.code)
    : await supabase.auth.verifyOtp({ type: plan.otpType, token_hash: plan.tokenHash });
  if (error) return { ok: false, reason: "link" };
  return { ok: true, next: plan.next };
}
