import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAccount } from "@/lib/auth/account";
import { createClient } from "@/lib/supabase/server";
import { AuthShell } from "@/components/auth/auth-shell";
import MembershipAdmin, { type MembershipRow } from "@/components/account/membership-admin";
import PromoAdmin, { type PromoRow } from "@/components/account/promo-admin";
import PaymentsAdmin, { type AdminOrder } from "@/components/account/payments-admin";
import PaymentMethodsAdmin from "@/components/account/payment-methods-admin";
import CouponAdmin, { type CouponRow } from "@/components/account/coupon-admin";
import PushToggle from "@/components/account/push-toggle";
import AcademyAdmin, { type AcademySubmission } from "@/components/account/academy-admin";
import type { PaymentMethodRow } from "@/lib/billing/manual";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function AdminPage() {
  const account = await getAccount();
  if (!account) redirect("/login?next=/admin");
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("ha_is_admin");
  if (isAdmin !== true) {
    return <AuthShell title="Admin">
      <div className="ha-panel p-6 text-[13px] leading-6 text-[var(--ha-muted)]">
        Akun <b className="text-[var(--ha-ink)]">{account.email}</b> bukan admin. Tambahkan email ini di Supabase → SQL Editor:
        <pre className="mt-3 overflow-x-auto rounded-lg bg-[var(--ha-bg)] p-3 font-mono text-[12px] text-[var(--ha-ink)]">{`insert into ha_private.admin_emails (email)\nvalues ('${account.email.toLowerCase()}');`}</pre>
        Email harus sudah dikonfirmasi.
      </div>
    </AuthShell>;
  }
  const [{ data }, { data: shadow }, { data: members }, { data: orders }, { data: methods }, { data: coupons }, { data: tasks }, { data: academy }] = await Promise.all([
    supabase.rpc("ha_list_promo_codes"),
    supabase.rpc("ha_shadow_summary"),
    supabase.rpc("ha_membership_members", { p_query: "" }),
    supabase.rpc("ha_admin_payment_orders", { p_status: null }),
    supabase.from("payment_methods").select("method,enabled,label,bank_name,account_name,account_number,network,address,qris_path,usdt_rate_idr,instructions").order("method"),
    supabase.rpc("ha_admin_coupons"),
    supabase.rpc("ha_admin_academy_submissions", { p_status: null }),
    supabase.rpc("ha_academy_progress"),
  ]);
  const reward = (academy ?? {}) as { reward_days?: number; reward_tier?: "vip" | "vvip" };
  const assetBase = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/payment-assets`;
  const rows = (shadow ?? []) as { rule: string; closed: number; wins: number; avg_net_r: number | null; net_r: number; profit_factor: number | null;
    t_stat: number | null; open_now: number; first_signal: string | null }[];
  const ruleName: Record<string, string> = {
    SW4: "Swing 4 jam · breakout 55 bar, trailing 3 ATR",
    IN15: "Intraday 15m · pullback ke VWAP searah tren 1 jam",
    SC5: "Scalp 5m · pullback ke VWAP searah tren 1 jam",
    GD4: "Gold 4 jam (XAUUSDT) · breakout 20 bar searah EMA50/200",
  };
  const passes = (r: (typeof rows)[number]) => r.closed >= 50 && (r.avg_net_r ?? 0) > 0 && (r.profit_factor ?? 0) >= 1.1;
  return <AuthShell wide title="Admin" subtitle="Pembayaran, membership, kode premium dan forward test sinyal.">
    <div className="mb-6"><PushToggle admin/></div>
    <PaymentsAdmin initial={(orders ?? []) as AdminOrder[]}/>
    <PaymentMethodsAdmin initial={(methods ?? []) as PaymentMethodRow[]} assetBase={assetBase}/>
    <CouponAdmin initial={(coupons ?? []) as CouponRow[]}/>
    <AcademyAdmin initial={(tasks ?? []) as AcademySubmission[]} rewardDays={reward.reward_days ?? 7} rewardTier={reward.reward_tier ?? "vvip"}/>
    <MembershipAdmin initial={(members ?? []) as MembershipRow[]}/>
    <section className="ha-panel mb-6 overflow-x-auto p-5">
      <h2 className="text-[15px] font-bold">Forward test (mode bayangan)</h2>
      <p className="mt-1 text-[12px] leading-5 text-[var(--ha-muted)]">Aturan kandidat berjalan live tapi tidak terlihat pelanggan. Syarat naik ke sinyal live (ditetapkan 3 Des 2026, sebelum hasil terlihat): ≥ 50 trade selesai, rata-rata R bersih &gt; 0 dan profit factor ≥ 1,1 setelah biaya &amp; funding. Backtest memperkirakan Scalp 5m dan Intraday 15m rugi, dan Swing 4 jam sekitar impas, jadi jangan berharap banyak yang lolos. t ≥ 2 berarti hasilnya kecil kemungkinan cuma kebetulan.</p>
      <table className="mt-4 w-full min-w-[620px] text-left text-[13px]">
        <thead className="text-[11px] uppercase tracking-wider text-[var(--ha-faint)]"><tr>{["Aturan", "Selesai", "Menang", "Rata-rata R bersih", "Total R bersih", "PF", "t", "Terbuka", "Sejak", "Status"].map(h => <th key={h} className="py-2 pr-4">{h}</th>)}</tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={10} className="py-4 text-[var(--ha-muted)]">Belum ada sinyal bayangan. Muncul otomatis saat kondisinya terpenuhi.</td></tr>}
          {rows.map(r => <tr key={r.rule} className="border-t border-[var(--ha-line)]">
            <td className="py-2.5 pr-4 font-semibold">{ruleName[r.rule] ?? r.rule}</td>
            <td className="py-2.5 pr-4 tabular-nums">{r.closed}/50</td>
            <td className="py-2.5 pr-4 tabular-nums">{r.wins}</td>
            <td className={"py-2.5 pr-4 tabular-nums " + ((r.avg_net_r ?? 0) > 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{r.avg_net_r === null ? "—" : `${r.avg_net_r > 0 ? "+" : ""}${Number(r.avg_net_r).toFixed(3)}R`}</td>
            <td className="py-2.5 pr-4 tabular-nums">{Number(r.net_r).toFixed(2)}R</td>
            <td className="py-2.5 pr-4 tabular-nums">{r.profit_factor === null ? "—" : Number(r.profit_factor).toFixed(2)}</td>
            <td className="py-2.5 pr-4 tabular-nums">{r.t_stat === null ? "—" : Number(r.t_stat).toFixed(1)}</td>
            <td className="py-2.5 pr-4 tabular-nums">{r.open_now}</td>
            <td className="py-2.5 pr-4 text-[var(--ha-muted)]">{r.first_signal ? new Date(r.first_signal).toLocaleDateString("id-ID") : "—"}</td>
            <td className={"py-2.5 pr-4 font-medium " + (passes(r) ? "text-[var(--ha-bull)]" : "text-[var(--ha-muted)]")}>{passes(r) ? "Lolos syarat" : r.closed >= 50 ? "Tidak lolos" : "Mengumpulkan data"}</td>
          </tr>)}
        </tbody>
      </table>
    </section>
    <h2 className="mb-3 text-[15px] font-bold">Kode premium</h2>
    <PromoAdmin initial={(data ?? []) as PromoRow[]}/>
  </AuthShell>;
}
