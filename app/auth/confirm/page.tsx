import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { confirmEmailLink } from "@/app/auth/confirm/actions";
import { isEmailOtpType } from "@/lib/auth/callback";
import { dictionary } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: dictionary[await getLocale()].auth.confirmTitle };
}

export default async function ConfirmEmailPage({ searchParams }: {
  searchParams: Promise<{ token_hash?: string; type?: string; next?: string }>;
}) {
  const { token_hash, type, next } = await searchParams;
  const t = dictionary[await getLocale()].auth;
  const ready = Boolean(token_hash?.trim()) && isEmailOtpType(type);
  const recovery = type === "recovery";

  return <AuthShell title={recovery ? t.confirmRecoveryTitle : t.confirmTitle}
    subtitle={ready ? (recovery ? t.confirmRecoveryBody : t.confirmBody) : t.confirmMissing}>
    {ready ? <form action={confirmEmailLink} className="ha-panel space-y-4 p-6">
      <input type="hidden" name="token_hash" value={token_hash}/>
      <input type="hidden" name="type" value={type}/>
      <input type="hidden" name="next" value={next ?? ""}/>
      <button type="submit" className="ha-btn-primary w-full justify-center py-3 text-[14px]">{t.confirmButton}</button>
    </form> : <p className="text-center text-[13px]">
      <Link href="/login" className="font-semibold text-[var(--ha-cyan)] hover:underline">{t.backToLogin}</Link>
    </p>}
  </AuthShell>;
}
