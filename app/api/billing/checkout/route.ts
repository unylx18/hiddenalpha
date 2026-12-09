import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { PLANS, isVipPlanId } from "@/lib/billing/plans";
import { XENDIT_API, buildExternalId, buildInvoiceBody, xenditAuthHeader } from "@/lib/billing/xendit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fail = (status: number, error: string) => Response.json({ success: false, error }, { status, headers: { "Cache-Control": "no-store" } });

/** Creates a Xendit invoice for the signed-in user and returns its payment page URL. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) return fail(401, "Silakan masuk dulu.");

  const body = await request.json().catch(() => null) as { plan?: unknown } | null;
  if (!isVipPlanId(body?.plan)) return fail(400, "Paket tidak dikenal.");
  const plan = PLANS[body.plan];

  const secret = process.env.XENDIT_SECRET_KEY;
  if (!secret || !process.env.SUPABASE_SERVICE_ROLE_KEY) return fail(503, "Pembayaran online segera hadir. Hubungi kami untuk aktivasi.");

  const admin = createAdminClient();
  // Re-use an unpaid invoice for the same plan instead of creating a new one per click.
  const since = new Date(Date.now() - 20 * 60 * 60 * 1000).toISOString();
  const { data: pending } = await admin.from("payments")
    .select("invoice_url,created_at").eq("user_id", user.id).eq("plan", plan.id).eq("status", "PENDING")
    .not("invoice_url", "is", null).gte("created_at", since).order("created_at", { ascending: false }).limit(1);
  if (pending?.[0]?.invoice_url) {
    return Response.json({ success: true, invoiceUrl: pending[0].invoice_url, reused: true }, { headers: { "Cache-Control": "no-store" } });
  }
  const { count } = await admin.from("payments").select("id", { count: "exact", head: true })
    .eq("user_id", user.id).gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
  if ((count ?? 0) >= 10) return fail(429, "Terlalu banyak percobaan checkout hari ini. Coba lagi besok atau hubungi support.");

  const externalId = buildExternalId(user.id, plan.id);
  const { error: insertError } = await admin.from("payments").insert({
    user_id: user.id, external_id: externalId, plan: plan.id, amount: plan.priceIdr,
  });
  if (insertError) return fail(500, "Checkout gagal dimulai. Coba lagi.");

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
    return fail(502, "Penyedia pembayaran sedang tidak tersedia. Coba lagi sebentar lagi.");
  }
  await admin.from("payments").update({ xendit_invoice_id: invoice.id, invoice_url: invoice.invoice_url }).eq("external_id", externalId);
  return Response.json({ success: true, invoiceUrl: invoice.invoice_url }, { headers: { "Cache-Control": "no-store" } });
}
