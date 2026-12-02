/**
 * Xendit Invoice helpers (pure, no network). The invoice page lets buyers pay
 * with QRIS, virtual accounts, e-wallets or cards; the webhook then confirms it.
 * Docs: https://developers.xendit.co/api-reference/#create-invoice
 */
import { timingSafeEqual } from "node:crypto";
import type { Plan } from "./plans";

export const XENDIT_API = "https://api.xendit.co";

export function xenditAuthHeader(secretKey: string): string {
  return "Basic " + Buffer.from(secretKey + ":").toString("base64");
}

/** Unique, traceable reference stored in our payments table and sent to Xendit. */
export function buildExternalId(userId: string, plan: Plan["id"], now = Date.now()): string {
  return `ha-${plan}-${userId.replace(/-/g, "").slice(0, 12)}-${now.toString(36)}`;
}

export function buildInvoiceBody(input: {
  externalId: string;
  plan: Plan;
  email: string;
  origin: string;
}) {
  return {
    external_id: input.externalId,
    amount: input.plan.priceIdr,
    currency: "IDR",
    payer_email: input.email,
    description: `Hidden Alpha ${input.plan.name}`,
    invoice_duration: 86_400,
    success_redirect_url: `${input.origin}/billing?status=success`,
    failure_redirect_url: `${input.origin}/billing?status=failed`,
    items: [{ name: input.plan.name, quantity: 1, price: input.plan.priceIdr }],
  };
}

/** Constant-time check of Xendit's `x-callback-token` header. Fails closed. */
export function isValidCallbackToken(received: string | null | undefined, expected: string | null | undefined): boolean {
  if (!received || !expected) return false;
  const a = Buffer.from(received, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export type InvoiceEvent = {
  id: string;
  externalId: string;
  status: "PAID" | "SETTLED" | "EXPIRED" | string;
  amount: number;
  paidAt: string | null;
  method: string | null;
};

/** Reads the fields we rely on from an invoice webhook or invoice GET response. */
export function parseInvoice(body: unknown): InvoiceEvent | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const id = typeof b.id === "string" ? b.id : null;
  const externalId = typeof b.external_id === "string" ? b.external_id : null;
  const status = typeof b.status === "string" ? b.status : null;
  // Invoice amount (what we asked for); paid_amount can include payer-borne fees.
  const amount = Number(b.amount ?? b.paid_amount);
  if (!id || !externalId || !status || !Number.isFinite(amount)) return null;
  const method = [b.payment_method, b.payment_channel].filter(v => typeof v === "string" && v).join(" / ") || null;
  return { id, externalId, status, amount: Math.round(amount), paidAt: typeof b.paid_at === "string" ? b.paid_at : null, method };
}

export const isPaidStatus = (status: string) => status === "PAID" || status === "SETTLED";
