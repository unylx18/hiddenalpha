import { resolveBybitEnv } from "@/lib/execution/bybit-order";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Public, secret-free execution status for the UI. */
export async function GET() {
  const env = resolveBybitEnv(process.env);
  return Response.json({
    configured: Boolean(process.env.BYBIT_API_KEY && process.env.BYBIT_API_SECRET),
    environment: env,
    maxRiskUsd: maxRiskUsd(),
    maxNotionalUsd: maxNotionalUsd(),
  }, { headers: { "Cache-Control": "no-store" } });
}

function maxRiskUsd() { const v = Number(process.env.HIDDENALPHA_MAX_RISK_USD ?? 25); return v > 0 ? v : 25; }
function maxNotionalUsd() { const v = Number(process.env.HIDDENALPHA_MAX_NOTIONAL_USD ?? 2500); return v > 0 ? v : 2500; }
