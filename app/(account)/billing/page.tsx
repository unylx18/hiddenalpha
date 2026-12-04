import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, CircleAlert, CircleCheck } from "lucide-react";
import { getAccount } from "@/lib/auth/account";
import { createClient } from "@/lib/supabase/server";
import { PLANS, formatIdr, tierLabel } from "@/lib/billing/plans";
import RedeemCode from "@/components/account/redeem-code";
import PaymentWatcher from "@/components/account/payment-watcher";
import { AuthShell } from "@/components/auth/auth-shell";
import { SUPPORT_EMAIL } from "@/components/legal/legal-page";
import CheckoutButton from "@/components/account/checkout-button";

export const metadata: Metadata = { title: "Paket & pembayaran" };

const fmtDate = (iso: string | null) => iso
  ? new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "—";

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ reason?: string; status?: string }> }) {
  const { reason, status } = await searchParams;
  const account = await getAccount();
  if (!account) redirect("/login?next=/billing");
  const supabase = await createClient();
  const { data: payments } = await supabase.from("payments")
    .select("id,plan,amount,status,paid_at,created_at,invoice_url,payment_method")
    .order("created_at", { ascending: false }).limit(12);
  const a = account.access;
  const paymentsLive = Boolean(process.env.XENDIT_SECRET_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.XENDIT_CALLBACK_TOKEN);
  const whatsapp = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP ?? "").replace(/\D/g, "");

  return <AuthShell wide title="Paket & pembayaran" subtitle={account.email}>
    {status === "success" && <PaymentWatcher/>}
    {status === "paid" && <p role="status" className="mb-4 flex items-center gap-2 rounded-lg border border-[var(--ha-bull-line)] bg-[var(--ha-bull-soft)] px-4 py-3 text-[13px] text-[var(--ha-bull)]">
      <CircleCheck size={16}/> Pembayaran berhasil dan paketmu sudah aktif. Terima kasih!</p>}
    {status === "failed" && <p role="alert" className="mb-4 rounded-lg border border-[var(--ha-bear-line)] bg-[var(--ha-bear-soft)] px-4 py-3 text-[13px] text-[var(--ha-bear)]">Pembayaran tidak selesai. Kamu tidak ditagih.</p>}
    {reason === "expired" && !a.hasAccess && <p role="alert" className="mb-4 flex items-center gap-2 rounded-lg border border-[var(--ha-warn)]/40 px-4 py-3 text-[13px] text-[var(--ha-warn)]">
      <CircleAlert size={16}/> Trial atau paket kamu sudah berakhir. Pilih paket untuk lanjut memakai terminal dan sinyal.</p>}

    <section className="ha-panel mb-5 flex flex-wrap items-center justify-between gap-4 p-5">
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">Paket saat ini</div>
        <div className="mt-1 text-[20px] font-bold">
          {tierLabel(a.tier)}
        </div>
        <div className="mt-1 text-[13px] text-[var(--ha-muted)]">
          {a.tier === "lifetime" ? <>Akses permanen, tidak perlu bayar lagi</> : a.hasAccess ? <>{a.tier === "trial" ? "Berakhir" : "Aktif sampai"} {fmtDate(a.endsAt)} · {a.daysLeft} hari tersisa</> : <>Berakhir {fmtDate(a.endsAt)}</>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2"><Link href="/account" className="ha-btn-ghost">Akun</Link>{a.hasAccess && <Link href="/terminal" className="ha-btn-ghost">Buka terminal <ArrowRight size={15}/></Link>}</div>
    </section>

    <div className="mb-5"><RedeemCode/></div>

    {a.tier !== "lifetime" && <section className="grid gap-4 md:grid-cols-2">
      {(["monthly", "yearly"] as const).map(id => {
        const p = PLANS[id];
        return <div key={id} className={"ha-panel relative p-5 " + (id === "yearly" ? "border-[var(--ha-line-strong)] shadow-[0_0_0_1px_rgba(34,200,245,.25)]" : "")}>
          {id === "yearly" && <span className="absolute right-4 top-4 rounded-full bg-[var(--ha-cyan-soft)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--ha-cyan)]">Paling hemat</span>}
          <div className="text-[14px] font-semibold text-[var(--ha-muted)]">{p.name}</div>
          <div className="mt-2 text-[30px] font-bold tabular-nums">{formatIdr(p.priceIdr)}<span className="text-[14px] font-medium text-[var(--ha-faint)]">/{id === "yearly" ? "tahun" : "bulan"}</span></div>
          <div className="mt-1 text-[12px] text-[var(--ha-faint)]">{id === "yearly" ? `Gratis 2 bulan · ${formatIdr(Math.round(p.priceIdr / 12))}/bulan` : "Bayar per bulan, tanpa perpanjangan otomatis"}</div>
          <div className="mt-5"><CheckoutButton plan={id} enabled={paymentsLive} label={!paymentsLive ? "Belum tersedia" : a.tier === id ? "Perpanjang" : a.hasAccess && a.tier !== "trial" ? "Ganti / perpanjang" : "Pilih paket"}/></div>
          <p className="mt-3 text-[11px] leading-5 text-[var(--ha-faint)]">{paymentsLive ? "Bayar dengan QRIS, virtual account bank, e-wallet atau kartu lewat Xendit. Bayar lebih awal menambah masa aktif di atas sisa yang ada." : "Checkout Xendit menyala setelah kunci sandbox atau production diisi. Sampai itu, pembayaran lewat kontak di bawah."}</p>
        </div>;
      })}
    </section>}
    {a.tier !== "lifetime" && !paymentsLive && <div className="ha-panel mt-4 p-5 text-center">
      <p className="text-[14px] font-semibold">Pembayaran online sedang disiapkan</p>
      <p className="mx-auto mt-1 max-w-xl text-[13px] leading-6 text-[var(--ha-muted)]">Mau berlangganan sekarang? Hubungi kami untuk bayar via transfer bank atau e-wallet. Setelah pembayaran diterima, kamu mendapat kode premium untuk dimasukkan di atas.</p>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {whatsapp && <a href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(`Halo, saya mau berlangganan Hidden Alpha Pro. Email akun: ${account.email}`)}`} target="_blank" rel="noopener noreferrer" className="ha-btn-primary">Chat WhatsApp</a>}
        <a href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Berlangganan Hidden Alpha Pro")}&body=${encodeURIComponent(`Email akun: ${account.email}`)}`} className="ha-btn-ghost">Email {SUPPORT_EMAIL}</a>
      </div>
    </div>}

    {payments && payments.length > 0 && <section className="ha-panel mt-5 overflow-hidden">
      <h2 className="border-b border-[var(--ha-line)] px-5 py-3 text-[13px] font-bold">Riwayat pembayaran</h2>
      <table className="w-full text-left text-[13px]">
        <tbody>{payments.map(p => <tr key={p.id} className="border-b border-[var(--ha-line)] last:border-b-0">
          <td className="px-5 py-3 text-[var(--ha-muted)]">{fmtDate(p.paid_at ?? p.created_at)}</td>
          <td className="px-5 py-3">{PLANS[p.plan as "monthly" | "yearly"]?.name ?? p.plan}</td>
          <td className="px-5 py-3 tabular-nums">{formatIdr(p.amount)}</td>
          <td className="px-5 py-3">{p.status === "PAID" ? <span className="text-[var(--ha-bull)]">Lunas{p.payment_method ? ` · ${p.payment_method}` : ""}</span>
            : p.status === "PENDING" && p.invoice_url ? <a href={p.invoice_url} className="text-[var(--ha-cyan)] underline">Menunggu pembayaran</a>
            : <span className="text-[var(--ha-faint)]">{p.status === "EXPIRED" ? "kedaluwarsa" : p.status === "FAILED" ? "gagal" : p.status.toLowerCase()}</span>}</td>
        </tr>)}</tbody>
      </table>
    </section>}

    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 text-[12px] text-[var(--ha-faint)]">
      <span>Ada pertanyaan soal pembayaran? Hubungi support.</span>
      <form action="/auth/signout" method="post"><button className="font-semibold text-[var(--ha-muted)] hover:text-[var(--ha-ink)]">Keluar</button></form>
    </div>
  </AuthShell>;
}
