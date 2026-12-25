import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import AuthForm from "@/components/auth/auth-form";
import { referralTrialLength } from "@/lib/billing/plans";
import { cleanVipCode } from "@/lib/billing/trial-claim";
import { dictionary } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: dictionary[await getLocale()].auth.signupTitle };
}

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ ref?: string; kode?: string }> }) {
  const { ref, kode } = await searchParams;
  const locale = await getLocale();
  const t = dictionary[locale].auth;
  const referral = ref && /^[A-Z2-9a-z]{7}$/.test(ref) ? ref.toUpperCase() : null;
  const code = cleanVipCode(kode);
  const bold = (text: string) => <b className="text-[var(--ha-ink)]">{text}</b>;
  return <AuthShell title={referral ? t.signupInvitedHeading : code ? t.signupCodeHeading : t.signupHeading}
    subtitle={referral ? <>{t.signupInvited} {bold(referralTrialLength(locale))}.</>
      : code ? <>{t.signupCode} {bold(code)}. {t.signupCodeRest}</>
      : t.signupSubtitle}>
    <AuthForm mode="signup" next="/onboarding" referral={referral} code={code}/>
  </AuthShell>;
}
