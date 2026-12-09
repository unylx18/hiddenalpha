import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import AuthForm from "@/components/auth/auth-form";
import { trialLength } from "@/lib/billing/plans";
import { dictionary } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: dictionary[await getLocale()].auth.signupTitle };
}

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  const { ref } = await searchParams;
  const locale = await getLocale();
  const t = dictionary[locale].auth;
  const referral = ref && /^[A-Z2-9a-z]{7}$/.test(ref) ? ref.toUpperCase() : null;
  return <AuthShell title={t.signupHeading(referral ? t.signupInvitedDays : trialLength(locale))}
    subtitle={referral
      ? <>{t.signupInvited} <b className="text-[var(--ha-ink)]">{t.signupInvitedDays}</b>{t.signupInvitedRest}</>
      : t.signupSubtitle}>
    <AuthForm mode="signup" next="/onboarding" referral={referral}/>
  </AuthShell>;
}
