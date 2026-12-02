/**
 * Bybit v5 order helpers (pure): request signing, order body, quantity rounding.
 * Network calls live in the server route; nothing here touches secrets storage.
 * Docs: https://bybit-exchange.github.io/docs/v5/order/create-order
 */
import { createHmac, randomUUID } from "node:crypto";

export type BybitEnv = "testnet" | "mainnet";
export const BYBIT_BASE_URL: Record<BybitEnv, string> = {
  testnet: "https://api-testnet.bybit.com",
  mainnet: "https://api.bybit.com",
};

/**
 * Mainnet requires BOTH BYBIT_ENV=mainnet AND HIDDENALPHA_ALLOW_LIVE_TRADING=true.
 * Anything else resolves to testnet, so a typo can never trade real money.
 */
export function resolveBybitEnv(env: Record<string, string | undefined>): BybitEnv {
  return env.BYBIT_ENV === "mainnet" && env.HIDDENALPHA_ALLOW_LIVE_TRADING === "true" ? "mainnet" : "testnet";
}

/** HMAC-SHA256 of timestamp + apiKey + recvWindow + payload (v5 spec). */
export function signBybit(secret: string, timestamp: string, apiKey: string, recvWindow: string, payload: string): string {
  return createHmac("sha256", secret).update(timestamp + apiKey + recvWindow + payload).digest("hex");
}

export function bybitHeaders(apiKey: string, secret: string, payload: string, now = Date.now(), recvWindow = "5000") {
  const timestamp = String(now);
  return {
    "Content-Type": "application/json",
    "X-BAPI-API-KEY": apiKey,
    "X-BAPI-TIMESTAMP": timestamp,
    "X-BAPI-RECV-WINDOW": recvWindow,
    "X-BAPI-SIGN-TYPE": "2",
    "X-BAPI-SIGN": signBybit(secret, timestamp, apiKey, recvWindow, payload),
  };
}

/** Round DOWN to the exchange step so the order never exceeds the planned risk. */
export function floorToStep(value: number, step: number): number {
  if (!(step > 0)) throw new Error("Invalid quantity step.");
  const decimals = Math.max(0, (String(step).split(".")[1] ?? "").length);
  const units = Math.floor(value / step + 1e-9);
  return Number((units * step).toFixed(decimals));
}

export function formatToTick(value: number, tick: number): string {
  const decimals = Math.max(0, (String(tick).split(".")[1] ?? "").length);
  return (Math.round(value / tick) * tick).toFixed(decimals);
}

export type OrderRequest = {
  symbol: string;
  side: "LONG" | "SHORT";
  qty: number;
  stopLoss: number;
  takeProfit: number;
  /** Reference price used to check stop/target sides. */
  referencePrice: number;
};

export function validateOrderRequest(o: OrderRequest): void {
  if (!/^[A-Z0-9]{2,20}USDT$/.test(o.symbol)) throw new Error("Only USDT linear perpetual symbols are supported.");
  if (o.side !== "LONG" && o.side !== "SHORT") throw new Error("Side must be LONG or SHORT.");
  for (const [k, v] of Object.entries({ qty: o.qty, stopLoss: o.stopLoss, takeProfit: o.takeProfit, referencePrice: o.referencePrice })) {
    if (!Number.isFinite(v) || v <= 0) throw new Error(`${k} must be a positive number.`);
  }
  if (o.side === "LONG" && !(o.stopLoss < o.referencePrice && o.takeProfit > o.referencePrice)) {
    throw new Error("For LONG, stop must be below and target above the entry.");
  }
  if (o.side === "SHORT" && !(o.stopLoss > o.referencePrice && o.takeProfit < o.referencePrice)) {
    throw new Error("For SHORT, stop must be above and target below the entry.");
  }
}

export function buildMarketOrderBody(o: OrderRequest, qtyStep: number, tickSize: number, linkId = "ha-" + randomUUID().slice(0, 18)) {
  validateOrderRequest(o);
  const qty = floorToStep(o.qty, qtyStep);
  if (qty <= 0) throw new Error("Quantity is below the exchange minimum step.");
  return {
    category: "linear",
    symbol: o.symbol,
    side: o.side === "LONG" ? "Buy" : "Sell",
    orderType: "Market",
    qty: String(qty),
    stopLoss: formatToTick(o.stopLoss, tickSize),
    takeProfit: formatToTick(o.takeProfit, tickSize),
    tpslMode: "Full",
    slTriggerBy: "MarkPrice",
    tpTriggerBy: "LastPrice",
    positionIdx: 0,
    orderLinkId: linkId,
  };
}
