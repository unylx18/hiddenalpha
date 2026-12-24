import { randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { clientIp, isDeviceId, TRIAL_RESULTS, type TrialResult } from "@/lib/billing/trial-claim";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEVICE_COOKIE = "ha_did";
const json = (status: number, body: Record<string, unknown>) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Starts the one-time 72-hour VIP trial for the signed-in account.
 * The database decides (public.ha_claim_trial): one trial per normalized email,
 * per device (cookie + browser storage id) and at most 3 per IP per week.
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json(401, { result: "failed" });
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return json(503, { result: "failed" });

  const body = await request.json().catch(() => null) as { device?: unknown } | null;
  const jar = await cookies();
  let cookieId = jar.get(DEVICE_COOKIE)?.value ?? "";
  if (!isDeviceId(cookieId)) {
    cookieId = randomUUID().replace(/-/g, "");
    jar.set(DEVICE_COOKIE, cookieId, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 400 });
  }
  const devices = [cookieId, typeof body?.device === "string" && isDeviceId(body.device) ? body.device : null].filter((x): x is string => Boolean(x));
  const ip = clientIp(await headers());

  const { data, error } = await createAdminClient().rpc("ha_claim_trial", { p_user: user.id, p_devices: devices, p_ip: ip });
  if (error) {
    console.error("ha_claim_trial failed", error.code);
    return json(500, { result: "failed" });
  }
  const result: TrialResult = (TRIAL_RESULTS as readonly string[]).includes(String(data)) ? data as TrialResult : "failed";
  return json(result === "granted" ? 200 : 409, { result });
}
