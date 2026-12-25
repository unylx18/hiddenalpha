import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requestDevices } from "@/lib/billing/device";
import { cleanVipCode } from "@/lib/billing/trial-claim";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (status: number, result: string) =>
  Response.json({ result }, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Redeems a code for the signed-in account. Short VIP codes go through
 * ha_redeem_trial_code (once per email and device); premium codes and longer
 * gifts go through ha_redeem_code with the user's own session.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json(401, "not_signed_in");
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return json(503, "failed");

  const body = await request.json().catch(() => null) as { code?: unknown; device?: unknown } | null;
  const code = cleanVipCode(body?.code);
  if (!code) return json(400, "invalid");
  const devices = await requestDevices(body?.device);

  const { data, error } = await createAdminClient().rpc("ha_redeem_trial_code", { p_user: user.id, p_code: code, p_devices: devices });
  if (error) {
    console.error("ha_redeem_trial_code failed", error.code);
    return json(500, "failed");
  }
  if (data !== "not_trial_code") return json(String(data).startsWith("redeemed_") ? 200 : 409, String(data));

  const premium = await supabase.rpc("ha_redeem_code", { p_code: code });
  if (premium.error) {
    console.error("ha_redeem_code failed", premium.error.code);
    return json(500, "failed");
  }
  return json(String(premium.data).startsWith("redeemed_") ? 200 : 409, String(premium.data));
}
