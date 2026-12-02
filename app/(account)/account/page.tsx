import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { getAccount } from "@/lib/auth/account";
import { createClient } from "@/lib/supabase/server";
import { tierLabel } from "@/lib/billing/plans";
import { AuthShell } from "@/components/auth/auth-shell";
import AccountSettings from "@/components/account/account-settings";
import RedeemCode from "@/components/account/redeem-code";

export const metadata: Metadata = { title: "Akun" };

export default async function AccountPage() {
  const account = await getAccount();
  if (!account) redirect("/login?next=/account");
  const supabase = await createClient();
  const [{ data: profile }, { data: link }, { data: referrals }] = await Promise.all([
    supabase.from("profiles").select("referral_code").eq("id", account.userId).maybeSingle(),
    supabase.from("telegram_links").select("username,linked_at").eq("user_id", account.userId).maybeSingle(),
    supabase.from("referrals").select("rewarded_at"),
  ]);
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const a = account.access;
  const planLabel = tierLabel(a.tier);

  return <AuthShell wide title="Akun" subtitle={account.email}>
    <section className="ha-panel mb-5 flex flex-wrap items-center justify-between gap-4 p-5">
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">Paket</div>
        <div className="mt-1 text-[18px] font-bold">{planLabel}</div>
        <div className="mt-1 text-[13px] text-[var(--ha-muted)]">{a.tier === "lifetime" ? "Akses permanen" : a.hasAccess ? `${a.daysLeft} hari tersisa` : "Akses berakhir"}</div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href="/billing" className="ha-btn-ghost">Paket & pembayaran</Link>
        {a.hasAccess && <Link href="/terminal" className="ha-btn-primary">Buka terminal <ArrowRight size={15}/></Link>}
      </div>
    </section>
    <div className="mb-5"><RedeemCode/></div>
    <AccountSettings
      userId={account.userId}
      displayName={account.displayName ?? ""}
      referralCode={profile?.referral_code ?? null}
      referralCount={referrals?.length ?? 0}
      referralRewarded={referrals?.filter(r => r.rewarded_at).length ?? 0}
      telegram={link ? { username: link.username, linkedAt: link.linked_at } : null}
      telegramBot={process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || null}
      origin={origin}
    />
  </AuthShell>;
}
