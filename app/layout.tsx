import type { Metadata } from "next";
import {
  Geist,
  Geist_Mono,
} from "next/font/google";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://hiddenalpha.vercel.app"),
  title: {
    default: "Hidden Alpha — Terminal trading kripto dengan sinyal berbasis aturan",
    template: "%s | Hidden Alpha",
  },
  description:
    "Sinyal crypto futures dengan entry, take profit, stop loss dan leverage, plus risk manager, jurnal dan analitik portofolio.",
  applicationName: "Hidden Alpha",
  keywords: ["Hidden Alpha", "crypto signals", "trading terminal", "risk management", "Bybit", "trading journal"],
  openGraph: {
    type: "website",
    siteName: "Hidden Alpha",
    title: "Hidden Alpha — Trading pakai rencana, bukan perasaan",
    description: "Sinyal crypto futures dengan entry, TP, SL dan leverage yang jelas, dicek terhadap aturan risikomu sendiri.",
    locale: "id_ID",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      className={`${geistSans.variable} ${geistMono.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}