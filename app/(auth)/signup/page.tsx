import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import AuthForm from "@/components/auth/auth-form";
import { TRIAL_DAYS } from "@/lib/billing/plans";

export const metadata: Metadata = { title: "Start your free trial" };

export default function SignupPage() {
  return <AuthShell title={`Try Hidden Alpha free for ${TRIAL_DAYS} days`}
    subtitle="Full access to signals, the terminal and risk tools. No card required.">
    <AuthForm mode="signup" next="/onboarding"/>
  </AuthShell>;
}
