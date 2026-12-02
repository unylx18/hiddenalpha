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
    default: "Hidden Alpha — Crypto trading terminal with rule-based signals",
    template: "%s | Hidden Alpha",
  },
  description:
    "Rule-based crypto futures signals with entry, take profit, stop loss and leverage, plus a risk manager, journal and portfolio analytics.",
  applicationName: "Hidden Alpha",
  keywords: ["Hidden Alpha", "crypto signals", "trading terminal", "risk management", "Bybit", "trading journal"],
  openGraph: {
    type: "website",
    siteName: "Hidden Alpha",
    title: "Hidden Alpha — Trade with a plan, not a feeling",
    description: "Crypto futures signals with exact entry, TP, SL and leverage, checked against your own risk rules.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable}`}
    >
      <body>{children}</body>
    </html>
  );
}