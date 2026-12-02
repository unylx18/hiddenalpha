import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import AuthForm from "@/components/auth/auth-form";
import { safeNext } from "@/lib/auth/routes";

export const metadata: Metadata = { title: "Masuk" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return <AuthShell title="Selamat datang kembali" subtitle="Masuk ke terminal trading kamu.">
    {error === "link" && <p role="alert" className="mb-4 rounded-lg border border-[var(--ha-warn)]/40 px-3 py-2 text-center text-[12px] text-[var(--ha-warn)]">
      Link sudah kedaluwarsa atau sudah dipakai. Minta link baru di bawah.
    </p>}
    <AuthForm mode="login" next={safeNext(next)}/>
  </AuthShell>;
}
