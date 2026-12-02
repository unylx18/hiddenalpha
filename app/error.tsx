"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset?: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return <main className="flex min-h-screen flex-col items-center justify-center bg-[var(--ha-bg)] px-5 text-center text-[var(--ha-ink)]">
    <p className="text-[13px] font-bold uppercase tracking-[.2em] text-[var(--ha-bear)]">Terjadi kesalahan</p>
    <h1 className="mt-3 text-[28px] font-bold tracking-tight">Halaman ini gagal dimuat</h1>
    <p className="mt-3 max-w-md text-[14px] leading-6 text-[var(--ha-muted)]">Coba lagi sebentar. Kalau masih gagal, hubungi support{error.digest ? <> dan sebutkan kode <code className="text-[var(--ha-ink)]">{error.digest}</code></> : null}.</p>
    <div className="mt-6 flex flex-wrap justify-center gap-2">
      {reset && <button onClick={() => reset()} className="ha-btn-primary">Coba lagi</button>}
      <Link href="/" className="ha-btn-ghost">Ke beranda</Link>
    </div>
  </main>;
}
