import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import AuthForm from "@/components/auth/auth-form";
import { TRIAL_DAYS } from "@/lib/billing/plans";

export const metadata: Metadata = { title: "Coba gratis" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  const { ref } = await searchParams;
  const referral = ref && /^[A-Z2-9a-z]{7}$/.test(ref) ? ref.toUpperCase() : null;
  return <AuthShell title={`Coba Hidden Alpha gratis ${referral ? 14 : TRIAL_DAYS} hari`}
    subtitle={referral
      ? <>Kamu diundang teman: trial jadi <b className="text-[var(--ha-ink)]">14 hari</b>. Akses penuh ke sinyal, terminal dan risk tools, tanpa kartu.</>
      : "Akses penuh ke sinyal, terminal dan risk tools. Tanpa kartu."}>
    <AuthForm mode="signup" next="/onboarding" referral={referral}/>
  </AuthShell>;
}
