import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getAccount } from "@/lib/auth/account";
import { createClient } from "@/lib/supabase/server";
import { ORDER_COLUMNS, type PaymentMethodRow, type PaymentOrder } from "@/lib/billing/manual";
import { AuthShell } from "@/components/auth/auth-shell";
import PayOrder from "@/components/account/pay-order";
import { dictionary } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/i18n/server";

export const metadata: Metadata = { title: "Pembayaran", robots: { index: false } };

export default async function PayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const account = await getAccount();
  if (!account) redirect(`/login?next=/billing/pay/${id}`);
  const supabase = await createClient();
  const { data: order } = await supabase.from("payment_orders").select(ORDER_COLUMNS).eq("id", id).maybeSingle();
  if (!order) notFound();
  const o = order as PaymentOrder;
  const { data: method } = await supabase.from("payment_methods")
    .select("method,enabled,label,bank_name,account_name,account_number,network,address,qris_path,usdt_rate_idr,instructions").eq("method", o.method).maybeSingle();
  const qrisUrl = method?.qris_path ? supabase.storage.from("payment-assets").getPublicUrl(method.qris_path).data.publicUrl : null;
  const locale = account.locale ?? await getLocale();
  return <AuthShell roomy title={dictionary[locale].pay.invoice + " " + o.invoice_no} subtitle={account.email}>
    <PayOrder order={o} method={(method as PaymentMethodRow | null) ?? null} qrisUrl={qrisUrl} userId={account.userId}
      email={account.email} whatsapp={(process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP ?? "").replace(/\D/g, "")}
      graceUntil={account.access.grace ? account.access.endsAt : null}/>
  </AuthShell>;
}
