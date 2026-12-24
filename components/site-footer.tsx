import Link from "next/link";
import { Logo } from "@/components/v2/logo-mark";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { createClient } from "@/lib/supabase/server";
import { dictionary } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/i18n/server";

async function viewerSignedIn(): Promise<boolean> {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    return Boolean(user);
  } catch {
    return false;
  }
}

export async function SiteFooter() {
  const t = dictionary[await getLocale()];
  return <footer className="border-t border-[var(--ha-line)]">
    <div className="mx-auto max-w-6xl px-5 py-8 text-[12px] leading-6 text-[var(--ha-faint)]">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <span>{t.footer.copyright(new Date().getFullYear())}</span>
        <nav className="flex flex-wrap gap-4">
          <Link href="/track-record" className="hover:text-[var(--ha-ink)]">{t.footer.track}</Link>
          <Link href="/android" className="hover:text-[var(--ha-ink)]">{t.footer.android}</Link>
          <Link href="/terms" className="hover:text-[var(--ha-ink)]">{t.footer.terms}</Link>
          <Link href="/privacy" className="hover:text-[var(--ha-ink)]">{t.footer.privacy}</Link>
          <Link href="/risk-disclosure" className="hover:text-[var(--ha-ink)]">{t.footer.risk}</Link>
        </nav>
      </div>
      <p className="mt-4 max-w-3xl">{t.footer.disclaimer}</p>
    </div>
  </footer>;
}

export async function SiteHeader() {
  const t = dictionary[await getLocale()];
  const signedIn = await viewerSignedIn();
  return <header className="sticky top-0 z-30 border-b border-[var(--ha-line)] bg-[var(--ha-bg)]/85 backdrop-blur">
    <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3.5">
      <Link href="/" className="flex items-center gap-2.5">
        <Logo size={32}/>
      </Link>
      <nav className="flex items-center gap-1 text-[13px]">
        <Link href="/track-record" className="hidden px-3 py-2 text-[var(--ha-muted)] hover:text-[var(--ha-ink)] sm:inline">{t.footer.track}</Link>
        {!signedIn && <Link href="/#harga" className="hidden px-3 py-2 text-[var(--ha-muted)] hover:text-[var(--ha-ink)] sm:inline">{t.footer.price}</Link>}
        {!signedIn && <Link href="/#faq" className="hidden px-3 py-2 text-[var(--ha-muted)] hover:text-[var(--ha-ink)] md:inline">{t.footer.faq}</Link>}
        <LanguageSwitcher compact/>
        {signedIn ? <>
          <Link href="/radar" className="px-3 py-2 font-semibold text-[var(--ha-muted)] hover:text-[var(--ha-ink)]">{t.nav.radar}</Link>
          <Link href="/account" className="px-3 py-2 font-semibold text-[var(--ha-muted)] hover:text-[var(--ha-ink)]">{t.nav.account}</Link>
          <form action="/auth/signout" method="post">
            <button className="px-3 py-2 font-semibold text-[var(--ha-muted)] hover:text-[var(--ha-ink)]">{t.nav.logOut}</button>
          </form>
        </> : <>
          <Link href="/login" className="px-3 py-2 font-semibold text-[var(--ha-muted)] hover:text-[var(--ha-ink)]">{t.footer.logIn}</Link>
          <Link href="/signup" className="ha-btn-primary">{t.footer.tryFree}</Link>
        </>}
      </nav>
    </div>
  </header>;
}
