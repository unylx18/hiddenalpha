import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { PLANS, isPlanId } from "@/lib/billing/plans";
import { XENDIT_API, buildExternalId, buildInvoiceBody, xenditAuthHeader } from "@/lib/billing/xendit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fail = (status: number, error: string) => Response.json({ success: false, error }, { status, headers: { "Cache-Control": "no-store" } });

/** Creates a Xendit invoice for the signed-in user and returns its payment page URL. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) return fail(401, "Sign in required.");

  const body = await request.json().catch(() => null) as { plan?: unknown } | null;
  if (!isPlanId(body?.plan)) return fail(400, "Unknown plan.");
  const plan = PLANS[body.plan];

  const secret = process.env.XENDIT_SECRET_KEY;
  if (!secret || !process.env.SUPABASE_SERVICE_ROLE_KEY) return fail(503, "Online payment is not configured yet.");

  const admin = createAdminClient();
  const externalId = buildExternalId(user.id, plan.id);
  const { error: insertError } = await admin.from("payments").insert({
    user_id: user.id, external_id: externalId, plan: plan.id, amount: plan.priceIdr,
  });
  if (insertError) return fail(500, "Could not start checkout. Please try again.");

  const origin = new URL(request.url).origin;
  const res = await fetch(`${XENDIT_API}/v2/invoices`, {
    method: "POST",
    headers: { Authorization: xenditAuthHeader(secret), "Content-Type": "application/json" },
    body: JSON.stringify(buildInvoiceBody({ externalId, plan, email: user.email, origin })),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  const invoice = res ? await res.json().catch(() => null) as { id?: string; invoice_url?: string } | null : null;
  if (!res?.ok || !invoice?.id || !invoice.invoice_url) {
    await admin.from("payments").update({ status: "FAILED" }).eq("external_id", externalId);
    return fail(502, "The payment provider is unavailable. Please try again in a moment.");
  }
  await admin.from("payments").update({ xendit_invoice_id: invoice.id, invoice_url: invoice.invoice_url }).eq("external_id", externalId);
  return Response.json({ success: true, invoiceUrl: invoice.invoice_url }, { headers: { "Cache-Control": "no-store" } });
}
