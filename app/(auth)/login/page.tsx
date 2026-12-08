import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import AuthForm from "@/components/auth/auth-form";
import { safeNext } from "@/lib/auth/routes";
import { dictionary } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: dictionary[await getLocale()].auth.loginTitle };
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const t = dictionary[await getLocale()].auth;
  return <AuthShell title={t.loginHeading} subtitle={t.loginSubtitle}>
    {(error === "link" || error === "oauth") && <p role="alert" className="mb-4 rounded-lg border border-[var(--ha-warn)]/40 px-3 py-2 text-center text-[12px] text-[var(--ha-warn)]">
      {error === "oauth" ? t.oauthError : t.linkExpired}
    </p>}
    <AuthForm mode="login" next={safeNext(next)}/>
  </AuthShell>;
}
