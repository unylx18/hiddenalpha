import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requestDevices } from "@/lib/billing/device";
import { clientIp, TRIAL_RESULTS, type TrialResult } from "@/lib/billing/trial-claim";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (status: number, body: Record<string, unknown>) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Starts the 3-day VIP trial for an account that came through a friend's invite.
 * Everyone else gets "no_invite" and stays on the free account until a code or a plan.
 * The database decides (public.ha_claim_trial): one trial per normalized email,
 * per device (cookie + browser storage id) and at most 3 per IP per week.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json(401, { result: "failed" });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return json(503, { result: "failed" });

  const body = await request.json().catch(() => null) as { device?: unknown } | null;
  const devices = await requestDevices(body?.device);
  const ip = clientIp(await headers());

  const { data, error } = await createAdminClient().rpc("ha_claim_trial", { p_user: user.id, p_devices: devices, p_ip: ip });
  if (error) {
    console.error("ha_claim_trial failed", error.code);
    return json(500, { result: "failed" });
  }
  const result: TrialResult = (TRIAL_RESULTS as readonly string[]).includes(String(data)) ? data as TrialResult : "failed";
  return json(result === "granted" ? 200 : 409, { result });
}
