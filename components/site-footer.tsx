import Link from "next/link";
import { LogoMark } from "@/components/v2/logo-mark";

export function SiteFooter() {
  return <footer className="border-t border-[var(--ha-line)]">
    <div className="mx-auto max-w-6xl px-5 py-8 text-[12px] leading-6 text-[var(--ha-faint)]">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <span>© {new Date().getFullYear()} Hidden Alpha · bagian dari Hidden Co</span>
        <nav className="flex flex-wrap gap-4">
          <Link href="/track-record" className="hover:text-[var(--ha-ink)]">Track record</Link>
          <Link href="/terms" className="hover:text-[var(--ha-ink)]">Syarat Layanan</Link>
          <Link href="/privacy" className="hover:text-[var(--ha-ink)]">Privasi</Link>
          <Link href="/risk-disclosure" className="hover:text-[var(--ha-ink)]">Pengungkapan Risiko</Link>
        </nav>
      </div>
      <p className="mt-4 max-w-3xl">Trading derivatif kripto dengan leverage berisiko tinggi; kerugian bisa lebih besar dari yang kamu perkirakan. Hidden Alpha menyediakan analisis pasar berbasis aturan yang bersifat edukasi, bukan saran investasi, dan bukan broker maupun exchange.</p>
    </div>
  </footer>;
}

export function SiteHeader() {
  return <header className="sticky top-0 z-30 border-b border-[var(--ha-line)] bg-[var(--ha-bg)]/85 backdrop-blur">
    <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5">
      <Link href="/" className="flex items-center gap-2.5">
        <LogoMark framed className="h-9 w-9"/>
        <span className="text-[14px] font-black tracking-tight">HIDDEN <span className="text-[var(--ha-cyan)]">ALPHA</span></span>
      </Link>
      <nav className="flex items-center gap-1 text-[13px]">
        <Link href="/track-record" className="hidden px-3 py-2 text-[var(--ha-muted)] hover:text-[var(--ha-ink)] sm:inline">Track record</Link>
        <Link href="/#harga" className="hidden px-3 py-2 text-[var(--ha-muted)] hover:text-[var(--ha-ink)] sm:inline">Harga</Link>
        <Link href="/#faq" className="hidden px-3 py-2 text-[var(--ha-muted)] hover:text-[var(--ha-ink)] md:inline">FAQ</Link>
        <Link href="/login" className="px-3 py-2 font-semibold text-[var(--ha-muted)] hover:text-[var(--ha-ink)]">Masuk</Link>
        <Link href="/signup" className="ha-btn-primary">Coba gratis</Link>
      </nav>
    </div>
  </header>;
}
