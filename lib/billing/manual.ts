/** Manual payments (QRIS, bank transfer, USDT): types and pure helpers. */
import type { PlanId } from "./plans.ts";

export type PayMethod = "qris" | "bank" | "usdt";
export const PAY_METHODS: PayMethod[] = ["qris", "bank", "usdt"];
export type OrderStatus = "awaiting_payment" | "submitted" | "approved" | "rejected" | "expired" | "cancelled";

export type PaymentMethodRow = {
  method: PayMethod;
  enabled: boolean;
  label: string | null;
  bank_name: string | null;
  account_name: string | null;
  account_number: string | null;
  network: string | null;
  address: string | null;
  qris_path: string | null;
  usdt_rate_idr: number | string | null;
  instructions: string | null;
};

export type PaymentOrder = {
  id: string;
  invoice_no: string;
  user_id: string | null;
  email: string | null;
  plan: PlanId;
  method: PayMethod;
  base_idr: number;
  /** Coupon discount in rupiah (0 without a coupon). */
  discount_idr?: number;
  coupon_code?: string | null;
  unique_code: number;
  amount_idr: number;
  amount_usdt: number | string | null;
  status: OrderStatus;
  proof_path: string | null;
  payer_name: string | null;
  payer_note: string | null;
  tx_ref: string | null;
  created_at: string;
  expires_at: string;
  submitted_at: string | null;
  reviewed_at: string | null;
  reject_reason: string | null;
  period_end: string | null;
};

export const ORDER_COLUMNS = "id,invoice_no,user_id,email,plan,method,base_idr,discount_idr,coupon_code,unique_code,amount_idr,amount_usdt,status,proof_path,payer_name,payer_note,tx_ref,created_at,expires_at,submitted_at,reviewed_at,reject_reason,period_end";

/** What the customer pays, as text: "Rp149.237" or "9.37 USDT". */
export function orderAmount(o: Pick<PaymentOrder, "method" | "amount_idr" | "amount_usdt">): string {
  if (o.method === "usdt" && o.amount_usdt !== null) return `${Number(o.amount_usdt).toFixed(2)} USDT`;
  return "Rp" + o.amount_idr.toLocaleString("id-ID");
}
/** Digits only, for the copy button. */
export function orderAmountRaw(o: Pick<PaymentOrder, "method" | "amount_idr" | "amount_usdt">): string {
  if (o.method === "usdt" && o.amount_usdt !== null) return Number(o.amount_usdt).toFixed(2);
  return String(o.amount_idr);
}
export const isOpenOrder = (o: Pick<PaymentOrder, "status" | "expires_at">, now = Date.now()) =>
  o.status === "awaiting_payment" && Date.parse(o.expires_at) > now;

/** An unpaid order past its deadline (the database may still say awaiting_payment). */
export const isExpiredOrder = (o: Pick<PaymentOrder, "status" | "expires_at">, now = Date.now()) =>
  o.status === "expired" || (o.status === "awaiting_payment" && Date.parse(o.expires_at) <= now);
/**
 * Orders that accept a payment proof, same statuses as ha_submit_payment. Expired orders
 * stay open for proof: someone who paid just before the deadline must not get stuck.
 */
export const canSubmitProof = (o: Pick<PaymentOrder, "status">) =>
  o.status === "awaiting_payment" || o.status === "rejected" || o.status === "expired";

/** Storage object key for a proof upload: "<user>/<order>-<time>.<ext>". */
export function proofKey(userId: string, orderId: string, fileName: string, now = Date.now()): string {
  const ext = (fileName.split(".").pop() ?? "").toLowerCase();
  const safe = ["png", "jpg", "jpeg", "webp", "pdf"].includes(ext) ? (ext === "jpeg" ? "jpg" : ext) : "jpg";
  return `${userId}/${orderId}-${now}.${safe}`;
}

/** Map RPC error text to a dictionary key. */
export function orderErrorKey(message: string): "rate" | "method" | "lifetime" | "generic" {
  if (/too many/i.test(message)) return "rate";
  if (/method unavailable/i.test(message)) return "method";
  if (/lifetime/i.test(message)) return "lifetime";
  return "generic";
}
