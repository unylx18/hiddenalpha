import { z } from "zod";
import { authorizeMutation } from "@/lib/security/authorize-mutation";
import {
  BYBIT_BASE_URL, buildMarketOrderBody, bybitHeaders, resolveBybitEnv,
} from "@/lib/execution/bybit-order";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({
  symbol: z.string().regex(/^[A-Z0-9]{2,20}USDT$/),
  side: z.enum(["LONG", "SHORT"]),
  riskUsd: z.number().positive(),
  stop: z.number().positive(),
  takeProfit: z.number().positive(),
});

function limit(name: string, fallback: number) {
  const v = Number(process.env[name] ?? fallback);
  return Number.isFinite(v) && v > 0 ? v : fallback;
}
function fail(status: number, error: string) {
  return Response.json({ success: false, error }, { status, headers: { "Cache-Control": "no-store" } });
}

async function getJson(url: string, init?: RequestInit) {
  const res = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(8000) });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) throw new Error(`Bybit HTTP ${res.status}`);
  return json;
}

/**
 * Places ONE market order with attached stop-loss and take-profit.
 * Guards: admin/cron authorization, configured keys, testnet unless live trading
 * is explicitly enabled, server-side risk and notional caps, price-side checks
 * against the current mark price, quantity rounded down to the exchange step.
 */
export async function POST(request: Request) {
  const unauthorized = await authorizeMutation(request);
  if (unauthorized) return unauthorized;

  const apiKey = process.env.BYBIT_API_KEY;
  const secret = process.env.BYBIT_API_SECRET;
  if (!apiKey || !secret) return fail(503, "Execution is not configured (BYBIT_API_KEY / BYBIT_API_SECRET).");

  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, "Invalid order request.");
  const order = parsed.data;

  const maxRisk = limit("HIDDENALPHA_MAX_RISK_USD", 25);
  const maxNotional = limit("HIDDENALPHA_MAX_NOTIONAL_USD", 2500);
  if (order.riskUsd > maxRisk) return fail(400, `Risk $${order.riskUsd} exceeds the server cap of $${maxRisk}.`);

  const env = resolveBybitEnv(process.env);
  const base = BYBIT_BASE_URL[env];

  try {
    const [instrument, ticker] = await Promise.all([
      getJson(`${base}/v5/market/instruments-info?category=linear&symbol=${order.symbol}`),
      getJson(`${base}/v5/market/tickers?category=linear&symbol=${order.symbol}`),
    ]);
    const info = instrument?.result?.list?.[0];
    const tick = ticker?.result?.list?.[0];
    if (!info || !tick) return fail(400, "Symbol not available on this Bybit environment.");

    const qtyStep = Number(info.lotSizeFilter?.qtyStep);
    const minQty = Number(info.lotSizeFilter?.minOrderQty);
    const tickSize = Number(info.priceFilter?.tickSize);
    const mark = Number(tick.markPrice);
    if (!(qtyStep > 0 && tickSize > 0 && mark > 0)) return fail(502, "Incomplete instrument data from Bybit.");

    const riskPerUnit = Math.abs(mark - order.stop);
    const qty = order.riskUsd / riskPerUnit;
    if (qty * mark > maxNotional) return fail(400, `Position notional exceeds the server cap of $${maxNotional}.`);

    const body = buildMarketOrderBody(
      { symbol: order.symbol, side: order.side, qty, stopLoss: order.stop, takeProfit: order.takeProfit, referencePrice: mark },
      qtyStep, tickSize,
    );
    if (Number(body.qty) < minQty) return fail(400, `Quantity ${body.qty} is below Bybit's minimum ${minQty}.`);

    const payload = JSON.stringify(body);
    const result = await getJson(`${base}/v5/order/create`, {
      method: "POST", headers: bybitHeaders(apiKey, secret, payload), body: payload,
    });
    if (result.retCode !== 0) return fail(502, `Bybit rejected the order: ${String(result.retMsg ?? "unknown")}`);

    return Response.json({
      success: true, environment: env,
      orderId: result.result?.orderId, orderLinkId: body.orderLinkId,
      symbol: body.symbol, side: body.side, qty: body.qty,
      stopLoss: body.stopLoss, takeProfit: body.takeProfit, markPrice: mark,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Execution failed.";
    return fail(message.startsWith("Bybit") ? 502 : 400, message);
  }
}
