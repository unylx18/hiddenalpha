import { createAdminClient } from "@/lib/supabase/admin";
import { XENDIT_API, isPaidStatus, isValidCallbackToken, parseInvoice, xenditAuthHeader } from "@/lib/billing/xendit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Xendit invoice callback. Trust chain: (1) the x-callback-token must match,
 * (2) the invoice is re-fetched from Xendit with our secret key, (3) the amount
 * must equal what we recorded at checkout, (4) applying it is idempotent.
 */
export async function POST(request: Request) {
  if (!isValidCallbackToken(request.headers.get("x-callback-token"), process.env.XENDIT_CALLBACK_TOKEN)) {
    return Response.json({ ok: false }, { status: 401 });
  }
  const secret = process.env.XENDIT_SECRET_KEY;
  if (!secret || !process.env.SUPABASE_SERVICE_ROLE_KEY) return Response.json({ ok: false, error: "not configured" }, { status: 503 });

  const event = parseInvoice(await request.json().catch(() => null));
  if (!event) return Response.json({ ok: false, error: "bad payload" }, { status: 400 });
  const admin = createAdminClient();

  if (isPaidStatus(event.status)) {
    const res = await fetch(`${XENDIT_API}/v2/invoices/${encodeURIComponent(event.id)}`, {
      headers: { Authorization: xenditAuthHeader(secret) }, signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    const confirmed = res?.ok ? parseInvoice(await res.json().catch(() => null)) : null;
    if (!confirmed || !isPaidStatus(confirmed.status) || confirmed.externalId !== event.externalId) {
      // Ask Xendit to retry later rather than trusting an unverified event.
      return Response.json({ ok: false, error: "unverified" }, { status: 409 });
    }
    const { data, error } = await admin.rpc("ha_apply_paid_invoice", {
      p_external_id: confirmed.externalId, p_invoice_id: confirmed.id, p_amount: confirmed.amount,
      p_paid_at: confirmed.paidAt, p_method: confirmed.method,
    });
    if (error) return Response.json({ ok: false }, { status: 500 });
    if (data !== "applied" && data !== "already_applied") console.error("xendit webhook not applied", { externalId: confirmed.externalId, result: data });
    return Response.json({ ok: true, result: data });
  }

  if (event.status === "EXPIRED") {
    await admin.from("payments").update({ status: "EXPIRED" }).eq("external_id", event.externalId).eq("status", "PENDING");
  }
  return Response.json({ ok: true });
}
