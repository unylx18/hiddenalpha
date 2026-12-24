import { createClient } from "@/lib/supabase/client";
import { isDeviceId, newDeviceId, TRIAL_RESULTS, type TrialResult } from "@/lib/billing/trial-claim";

const DEVICE_KEY = "hiddenalpha:device";
export const REFERRAL_KEY = "hiddenalpha:referral";

/** Stable per-browser id sent with the trial claim. */
export function browserDeviceId(): string | null {
  try {
    const have = window.localStorage.getItem(DEVICE_KEY);
    if (isDeviceId(have)) return have;
    const fresh = newDeviceId();
    window.localStorage.setItem(DEVICE_KEY, fresh);
    return fresh;
  } catch { return null; }
}

export async function claimTrial(): Promise<TrialResult> {
  try {
    const res = await fetch("/api/trial/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ device: browserDeviceId() }),
    });
    const j = await res.json().catch(() => ({})) as { result?: string };
    return (TRIAL_RESULTS as readonly string[]).includes(String(j.result)) ? j.result as TrialResult : "failed";
  } catch { return "failed"; }
}

/**
 * Claims the referral code saved at signup. The code stays in storage when the
 * account is not eligible yet, so a later retry (after the trial exists) can succeed.
 */
export async function claimStoredReferral(): Promise<string | null> {
  let code: string | null = null;
  try { code = window.localStorage.getItem(REFERRAL_KEY); } catch { return null; }
  if (!code) return null;
  const { data, error } = await createClient().rpc("ha_claim_referral", { p_code: code });
  const result = error ? "failed" : String(data ?? "failed");
  if (result === "claimed" || result === "already_claimed" || result === "unknown_code" || result === "self") {
    try { window.localStorage.removeItem(REFERRAL_KEY); } catch { /* ignore */ }
  }
  return result;
}
