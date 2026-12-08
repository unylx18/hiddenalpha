import Link from "next/link";
import { Logo } from "@/components/v2/logo-mark";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";

/** Centered card used by login, signup, onboarding and billing pages. */
export function AuthShell({ title, subtitle, children, wide = false, roomy = false }: {
  title: string; subtitle?: React.ReactNode; children: React.ReactNode; wide?: boolean; roomy?: boolean;
}) {
  return <div className="relative min-h-screen overflow-hidden bg-[var(--ha-bg)] text-[var(--ha-ink)]">
    <div aria-hidden className="pointer-events-none absolute inset-0 [background-image:radial-gradient(900px_420px_at_50%_-10%,rgba(34,200,245,.12),transparent),radial-gradient(600px_300px_at_90%_110%,rgba(10,132,255,.08),transparent)]"/>
    <header className="relative mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
      <Link href="/" className="flex items-center gap-2.5">
        <Logo size={32}/>
      </Link>
      <LanguageSwitcher compact/>
    </header>
    <main className={"relative mx-auto px-5 pb-16 pt-6 " + (wide ? "max-w-4xl" : roomy ? "max-w-3xl" : "max-w-md")}>
      <div className="mb-6 text-center">
        <h1 className="text-[26px] font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-2 text-[14px] leading-6 text-[var(--ha-muted)]">{subtitle}</p>}
      </div>
      {children}
    </main>
  </div>;
}
