import type { Metadata } from "next";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { Download } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site-footer";
import { LogoMark } from "@/components/v2/logo-mark";
import { getLocale } from "@/lib/i18n/server";
import { ANDROID_APP } from "@/lib/android-app";

const COPY = {
  id: {
    title: "Hidden Alpha untuk Android",
    lede: "Aplikasi yang sama dengan website, dibuka layar penuh langsung dari HP. Akun, paket dan datamu tetap satu.",
    button: "Download APK", soon: "APK sedang disiapkan.",
    meta: (v: string, mb: string) => `Versi ${v} · ${mb} MB · Android 7 ke atas`,
    stepsTitle: "Cara pasang",
    steps: [
      "Tekan Download APK, lalu buka file HiddenAlpha.apk yang sudah terunduh.",
      "Kalau Android bertanya, izinkan browser kamu memasang aplikasi dari sumber ini.",
      "Tekan Pasang, buka Hidden Alpha, lalu masuk dengan akunmu.",
      "Izinkan notifikasi supaya sinyal baru langsung muncul di HP.",
    ],
    safety: "Unduh APK hanya dari hiddenalpha.app. Aplikasi ini tidak pernah meminta PIN, seed phrase atau API key exchange.",
    iosTitle: "Pakai iPhone?",
    ios: "Buka hiddenalpha.app di Safari, tekan tombol Bagikan, lalu pilih Tambahkan ke Layar Utama.",
  },
  en: {
    title: "Hidden Alpha for Android",
    lede: "The same app as the website, full screen and one tap away. One account, one plan, the same data.",
    button: "Download APK", soon: "The APK is being prepared.",
    meta: (v: string, mb: string) => `Version ${v} · ${mb} MB · Android 7 and up`,
    stepsTitle: "How to install",
    steps: [
      "Tap Download APK, then open the downloaded HiddenAlpha.apk.",
      "If Android asks, allow your browser to install apps from this source.",
      "Tap Install, open Hidden Alpha and log in with your account.",
      "Allow notifications so new signals reach your phone right away.",
    ],
    safety: "Only download the APK from hiddenalpha.app. The app never asks for a PIN, a seed phrase or exchange API keys.",
    iosTitle: "On an iPhone?",
    ios: "Open hiddenalpha.app in Safari, tap Share, then Add to Home Screen.",
  },
};

export async function generateMetadata(): Promise<Metadata> {
  const c = COPY[await getLocale()];
  return { title: c.title, description: c.lede };
}

export default async function AndroidPage() {
  const c = COPY[await getLocale()];
  const file = join(process.cwd(), "public", "downloads", "hiddenalpha.apk");
  const mb = ANDROID_APP.sizeMb ?? (existsSync(file) ? (statSync(file).size / 1e6).toFixed(1) : null);
  return <div className="min-h-screen bg-[var(--ha-bg)] text-[var(--ha-ink)]">
    <SiteHeader/>
    <main className="mx-auto max-w-2xl px-5 py-12 md:py-16">
      <LogoMark framed className="h-20 w-20"/>
      <h1 className="mt-6 text-[30px] font-semibold tracking-[-0.02em] md:text-[36px]">{c.title}</h1>
      <p className="mt-3 text-[16px] leading-7 text-[var(--ha-muted)]">{c.lede}</p>
      {mb ? <>
        <a href="/downloads/hiddenalpha.apk" download="HiddenAlpha.apk" className="ha-btn-primary mt-7 px-6 py-3 text-[15px]"><Download size={17}/> {c.button}</a>
        <p className="mt-3 text-[13px] text-[var(--ha-faint)]">{c.meta(ANDROID_APP.version, mb)}</p>
      </> : <p className="mt-7 text-[14px] text-[var(--ha-muted)]">{c.soon}</p>}

      <h2 className="mt-12 text-[19px] font-semibold">{c.stepsTitle}</h2>
      <ol className="mt-4 list-decimal space-y-3 pl-5 text-[15px] leading-7 text-[var(--ha-muted)] marker:text-[var(--ha-cyan)]">
        {c.steps.map(s => <li key={s}>{s}</li>)}
      </ol>
      <p className="mt-6 text-[13px] leading-6 text-[var(--ha-muted)]">{c.safety}</p>

      <h2 className="mt-12 text-[19px] font-semibold">{c.iosTitle}</h2>
      <p className="mt-2 text-[15px] leading-7 text-[var(--ha-muted)]">{c.ios}</p>
    </main>
    <SiteFooter/>
  </div>;
}
