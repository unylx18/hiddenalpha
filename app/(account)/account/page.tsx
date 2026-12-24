import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { getAccount } from "@/lib/auth/account";
import { createClient } from "@/lib/supabase/server";
import { formatAccessLeft, tierLabel } from "@/lib/billing/plans";
import { AuthShell } from "@/components/auth/auth-shell";
import AccountSettings from "@/components/account/account-settings";
import RedeemCode from "@/components/account/redeem-code";
import PushToggle from "@/components/account/push-toggle";
import { telegramAlertsEnabled } from "@/lib/telegram/enabled";
import { dictionary } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const account = await getAccount();
  const locale = account?.locale ?? await getLocale();
  return { title: dictionary[locale].account.metaTitle };
}

export default async function AccountPage() {
  const account = await getAccount();
  if (!account) redirect("/login?next=/account");
  const locale = account.locale ?? await getLocale();
  const t = dictionary[locale];
  const copy = t.account;
  const supabase = await createClient();
  const telegramOn = telegramAlertsEnabled();
  const [{ data: profile }, linkResult, { data: referrals }] = await Promise.all([
    supabase.from("profiles").select("referral_code").eq("id", account.userId).maybeSingle(),
    telegramOn
      ? supabase.from("telegram_links").select("username,linked_at").eq("user_id", account.userId).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("referrals").select("rewarded_at"),
  ]);
  const link = linkResult.data;
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("x-forwarded-host") ?? h.get("host")}`;
  const access = account.access;
  const planLabel = access.tier === "trial" ? t.nav.trial : access.tier === "lifetime" ? t.nav.lifetime : access.tier === "none" ? t.nav.none : tierLabel(access.tier).replace(/^VIP/, account.membership === "vvip" ? "VVIP" : "VIP");

  return <AuthShell wide title={copy.title} subtitle={account.email}>
    <section className="ha-panel mb-5 flex flex-wrap items-center justify-between gap-4 p-5">
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">{copy.plan}</div>
        <div className="mt-1 text-[18px] font-bold">{planLabel} {account.membership === "vvip" && <span className="ml-1 rounded-full bg-[var(--ha-warn)]/15 px-2 py-0.5 text-[11px] font-bold text-[var(--ha-warn)]">VVIP</span>}</div>
        <div className="mt-1 text-[13px] text-[var(--ha-muted)]">{access.tier === "lifetime" ? copy.lifetime : access.hasAccess ? (formatAccessLeft(access, locale) ?? copy.ended) : copy.ended}</div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href="/billing" className="ha-btn-ghost">{copy.billing}</Link>
        {access.hasAccess && <Link href="/terminal" className="ha-btn-primary">{copy.openTerminal} <ArrowRight size={15}/></Link>}
      </div>
    </section>
    <div className="mb-5"><RedeemCode/></div>
    <div className="mb-5"><PushToggle/></div>
    <AccountSettings
      userId={account.userId}
      displayName={account.displayName ?? ""}
      referralCode={profile?.referral_code ?? null}
      referralCount={referrals?.length ?? 0}
      referralRewarded={referrals?.filter(r => r.rewarded_at).length ?? 0}
      telegram={link ? { username: link.username, linkedAt: link.linked_at } : null}
      telegramBot={telegramOn ? process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME || null : null}
      origin={origin}
    />
    <form action="/auth/signout" method="post" className="mt-6 text-center">
      <button className="text-[13px] font-semibold text-[var(--ha-muted)] hover:text-[var(--ha-ink)]">{copy.logOut}</button>
    </form>
  </AuthShell>;
}
