// Source for the Supabase Edge Function `signals-scan`. Deployed as a single
// esbuild bundle (scripts/build-signals-edge.sh) so it shares the exact engine
// code with the Next.js app. Triggered every 5 minutes by pg_cron + pg_net.
import { runSignalScan, type SignalStore } from "../../../lib/trading/v2/signal-scanner";

declare const Deno: { env: { get(name: string): string | undefined }; serve(h: (req: Request) => Response | Promise<Response>): void };

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

async function rest(path: string, init: RequestInit & { prefer?: string } = {}) {
  const headers: Record<string, string> = { apikey: SERVICE_KEY, "Content-Type": "application/json" };
  if (!SERVICE_KEY.startsWith("sb_")) headers.Authorization = `Bearer ${SERVICE_KEY}`;
  if (init.prefer) headers.Prefer = init.prefer;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers });
  if (!res.ok) throw new Error(`PostgREST ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}

const store: SignalStore = {
  async listActive() {
    const res = await rest("ha_signals?select=id,symbol,timeframe,side,entry,stop,take_profit,signal_at,status&status=in.(PENDING,OPEN)&limit=100");
    return res.json();
  },
  async update(id, patch) {
    await rest(`ha_signals?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch), prefer: "return=minimal" });
  },
  async insert(rows) {
    const res = await rest("ha_signals?on_conflict=symbol,timeframe,bar_time,source&select=id", {
      method: "POST", body: JSON.stringify(rows), prefer: "resolution=ignore-duplicates,return=representation",
    });
    return ((await res.json()) as unknown[]).length;
  },
};

Deno.serve(async (req) => {
  // The shared secret lives only in the database (ha_private.settings); the
  // service-role-only RPC compares it in constant time.
  const provided = req.headers.get("x-cron-secret") ?? "";
  let allowed = false;
  if (provided.length >= 32) {
    try {
      const res = await rest("rpc/ha_verify_cron_secret", { method: "POST", body: JSON.stringify({ p_secret: provided }) });
      allowed = (await res.json()) === true;
    } catch { allowed = false; }
  }
  if (!allowed) {
    return Response.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await runSignalScan(store);
    return Response.json({ success: true, ...result });
  } catch (error) {
    return Response.json({ success: false, error: String(error).slice(0, 300) }, { status: 502 });
  }
});
