import Link from "next/link";
import type { AccessState } from "@/lib/billing/plans";

/** Thin top bar in the app when a trial or paid period is about to end. */
export function ExpiryBanner({ access }: { access: AccessState }) {
  if (!access.hasAccess || access.daysLeft === null || access.daysLeft > 3) return null;
  const trial = access.tier === "trial";
  const when = access.daysLeft <= 1 ? "hari ini atau besok" : `dalam ${access.daysLeft} hari`;
  return <div role="status" className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-[#f5b942]/30 bg-[#2a1f05] px-4 py-2 text-center text-[12px] text-[#f5d58a]">
    <span>{trial ? `Trial gratismu berakhir ${when}.` : `Paketmu berakhir ${when}.`} Setelah itu terminal dan sinyal terkunci.</span>
    <Link href="/billing" className="font-bold text-[#ffe3a3] underline underline-offset-2 hover:text-white">{trial ? "Pilih paket" : "Perpanjang"}</Link>
  </div>;
}
