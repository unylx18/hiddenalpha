import Link from "next/link";
import { Logo } from "@/components/v2/logo-mark";

export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@hiddenalpha.app";
const SUPPORT_WHATSAPP = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP ?? "").replace(/\D/g, "");

/** WhatsApp is the support channel; the email address is only a fallback when no number is set. */
export const SUPPORT_LABEL = SUPPORT_WHATSAPP ? `WhatsApp +${SUPPORT_WHATSAPP}` : SUPPORT_EMAIL;
export function SupportLink({ className }: { className?: string }) {
  return SUPPORT_WHATSAPP
    ? <a className={className} href={`https://wa.me/${SUPPORT_WHATSAPP}`} target="_blank" rel="noopener noreferrer">{SUPPORT_LABEL}</a>
    : <a className={className} href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;
}

/** Shared layout for Terms, Privacy and Risk Disclosure. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return <div className="min-h-screen bg-[var(--ha-bg)] text-[var(--ha-ink)]">
    <header className="border-b border-[var(--ha-line)]">
      <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-4">
        <Link href="/" className="flex items-center gap-2.5">
          <Logo size={30}/>
        </Link>
        <nav className="flex gap-4 text-[12px] text-[var(--ha-muted)]">
          <Link href="/terms" className="hover:text-[var(--ha-ink)]">Syarat</Link>
          <Link href="/privacy" className="hover:text-[var(--ha-ink)]">Privasi</Link>
          <Link href="/risk-disclosure" className="hover:text-[var(--ha-ink)]">Risiko</Link>
        </nav>
      </div>
    </header>
    <main className="mx-auto max-w-3xl px-5 py-12">
      <h1 className="text-[30px] font-bold tracking-tight">{title}</h1>
      <p className="mt-2 text-[12px] text-[var(--ha-faint)]">Terakhir diperbarui {updated}</p>
      <article className="mt-8 space-y-6 text-[14px] leading-7 text-[var(--ha-muted)] [&_h2]:mt-10 [&_h2]:text-[17px] [&_h2]:font-semibold [&_h2]:text-[var(--ha-ink)] [&_li]:ml-5 [&_li]:list-disc [&_a]:text-[var(--ha-cyan)] [&_a]:underline">
        {children}
      </article>
      <p className="mt-12 border-t border-[var(--ha-line)] pt-6 text-[12px] text-[var(--ha-faint)]">Pertanyaan: <SupportLink className="text-[var(--ha-cyan)] underline"/></p>
    </main>
  </div>;
}
