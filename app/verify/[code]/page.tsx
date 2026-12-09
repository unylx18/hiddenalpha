import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, ShieldX } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { MODULES } from "@/lib/academy/modules";
import { Logo } from "@/components/v2/logo-mark";
import PrintButton from "@/components/account/print-button";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Verifikasi Sertifikat Academy", robots: { index: false } };

type Cert = { code: string; full_name: string; issued_at: string };

export default async function VerifyPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const supabase = await createClient();
  const { data } = await supabase.rpc("ha_verify_certificate", { p_code: decodeURIComponent(code).slice(0, 40) });
  const cert = ((data ?? []) as Cert[])[0];
  const date = cert ? new Date(cert.issued_at).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" }) : "";

  return <main className="min-h-dvh bg-[var(--ha-bg)] px-4 py-10 print:bg-white print:p-0">
    <div className="mx-auto max-w-[900px]">
      {!cert ? <div className="ha-panel mx-auto max-w-md p-8 text-center">
        <ShieldX size={34} className="mx-auto text-[var(--ha-bear)]"/>
        <h1 className="mt-3 text-[18px] font-semibold">Sertifikat tidak ditemukan</h1>
        <p className="mt-1 text-[13px] text-[var(--ha-muted)]">Kode <b className="font-mono">{decodeURIComponent(code).slice(0, 40)}</b> tidak terdaftar di Hidden Alpha Academy.</p>
        <Link href="/" className="ha-btn-ghost mt-5 inline-flex">Ke Hidden Alpha</Link>
      </div> : <>
        <article className="relative overflow-hidden rounded-3xl border border-[var(--ha-line-strong)] bg-[radial-gradient(120%_120%_at_0%_0%,rgba(34,200,245,.18),transparent_55%),radial-gradient(100%_100%_at_100%_100%,rgba(167,139,250,.16),transparent_60%),var(--ha-surface)] p-8 text-center md:p-14 print:border-[#0b2a3a] print:bg-white print:text-black">
          <div className="flex items-center justify-center gap-2 text-[13px] font-semibold tracking-[.2em] text-[var(--ha-cyan)] print:text-[#0b6f8c]"><Logo size={26}/>HIDDEN ALPHA ACADEMY</div>
          <p className="mt-8 text-[12px] uppercase tracking-[.3em] text-[var(--ha-faint)]">Sertifikat Penyelesaian</p>
          <h1 className="mt-4 text-[30px] font-bold tracking-tight md:text-[42px]">{cert.full_name}</h1>
          <p className="mx-auto mt-4 max-w-xl text-[14px] leading-6 text-[var(--ha-muted)] print:text-[#333]">
            telah menyelesaikan dan lulus kuis seluruh {MODULES.length} modul Hidden Alpha Academy, dari Support &amp; Resistance sampai Trading Plan &amp; Final Assessment.</p>
          <div className="mx-auto mt-6 flex max-w-2xl flex-wrap justify-center gap-1.5">
            {MODULES.map(m => <span key={m.n} className="rounded-full border border-[var(--ha-line)] px-2 py-0.5 text-[10px] text-[var(--ha-muted)] print:text-[#333]">{String(m.n).padStart(2, "0")} {m.title}</span>)}
          </div>
          <div className="mt-10 grid gap-4 text-[12px] sm:grid-cols-2">
            <div><div className="text-[var(--ha-faint)]">Tanggal terbit</div><div className="mt-1 font-semibold">{date}</div></div>
            <div><div className="text-[var(--ha-faint)]">Kode verifikasi</div><div className="mt-1 font-mono font-semibold">{cert.code}</div></div>
          </div>
          <p className="mx-auto mt-8 max-w-xl text-[10px] leading-4 text-[var(--ha-faint)]">Pencapaian edukasi internal Hidden Alpha. Bukan sertifikasi profesional, lisensi, atau izin sebagai penasihat keuangan.</p>
        </article>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-3 print:hidden">
          <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--ha-bull)]"><BadgeCheck size={16}/>Terverifikasi di hiddenalpha</span>
          <PrintButton label="Cetak / simpan PDF"/>
        </div>
      </>}
    </div>
  </main>;
}
