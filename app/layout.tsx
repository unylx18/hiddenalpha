import type { Metadata, Viewport } from "next";
import {
  Geist,
  Geist_Mono,
} from "next/font/google";

import "./globals.css";
import { I18nProvider } from "@/components/i18n/provider";
import { getLocale } from "@/lib/i18n/server";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

/** Phones: edge-to-edge under the notch, brand-coloured browser bar, no forced zoom lock. */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#03090f",
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://www.hiddenalpha.app"),
  title: {
    default: "Hidden Alpha — Terminal trading kripto dengan sinyal berbasis aturan",
    template: "%s | Hidden Alpha",
  },
  description:
    "Radar live ratusan pasar crypto futures, terminal untuk pair apa pun, kalkulator risiko, jurnal dan sinyal dengan track record publik.",
  applicationName: "Hidden Alpha",
  appleWebApp: { capable: true, title: "Hidden Alpha", statusBarStyle: "black-translucent" },
  keywords: ["Hidden Alpha", "terminal trading crypto", "radar pasar crypto", "funding rate", "crypto futures", "jurnal trading", "kalkulator risiko"],
  openGraph: {
    type: "website",
    siteName: "Hidden Alpha",
    title: "Hidden Alpha — Seluruh pasar crypto futures, satu layar",
    description: "Radar live ratusan pasar crypto futures, chart dan analisis per pair, kalkulator risiko dan jurnal. Dalam bahasa Indonesia.",
    locale: "id_ID",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();
  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable}`}
    >
      <body><I18nProvider initialLocale={locale}>{children}</I18nProvider></body>
    </html>
  );
}