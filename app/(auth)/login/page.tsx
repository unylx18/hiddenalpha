import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import AuthForm from "@/components/auth/auth-form";
import { safeNext } from "@/lib/auth/routes";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return <AuthShell title="Welcome back" subtitle="Sign in to your trading terminal.">
    {error === "link" && <p role="alert" className="mb-4 rounded-lg border border-[var(--ha-warn)]/40 px-3 py-2 text-center text-[12px] text-[var(--ha-warn)]">
      That link has expired or was already used. Request a new one below.
    </p>}
    <AuthForm mode="login" next={safeNext(next)}/>
  </AuthShell>;
}
