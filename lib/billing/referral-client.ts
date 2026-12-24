import { claimStoredReferral as claim } from "@/lib/billing/claim-client";

/**
 * Claims the referral code saved at signup. The code stays in storage when the
 * request fails or the account is not eligible yet, so a later visit can retry.
 */
export async function claimStoredReferral(): Promise<boolean> {
  return (await claim()) === "claimed";
}
