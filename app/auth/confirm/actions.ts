"use server";

import { redirect } from "next/navigation";
import { loginErrorPath, planAuthCallback } from "@/lib/auth/callback";
import { completeAuthPlan } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

/** Button on /auth/confirm. A GET must not call verifyOtp — mail scanners prefetch links. */
export async function confirmEmailLink(formData: FormData) {
  const next = String(formData.get("next") ?? "");
  const plan = planAuthCallback({
    tokenHash: String(formData.get("token_hash") ?? ""),
    type: String(formData.get("type") ?? ""),
    next,
  });
  const supabase = await createClient();
  const result = await completeAuthPlan(supabase, plan);
  if (!result.ok) redirect(loginErrorPath(result.reason, next));
  redirect(result.next);
}
