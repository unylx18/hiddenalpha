import { createClient } from "@/lib/supabase/client";

const KEY = "hiddenalpha:referral";

/**
 * Claims the referral code saved at signup. The database only accepts it while a trial is
 * running, so call this after the trial has been granted. A network failure keeps the code
 * for the next visit; any answer from the database settles it.
 */
export async function claimStoredReferral(): Promise<boolean> {
  try {
    const code = window.localStorage.getItem(KEY);
    if (!code) return false;
    const { data, error } = await createClient().rpc("ha_claim_referral", { p_code: code });
    if (error) return false;
    window.localStorage.removeItem(KEY);
    return data === "claimed";
  } catch { return false; }
}
