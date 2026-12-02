import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAccount } from "@/lib/auth/account";
import { createClient } from "@/lib/supabase/server";
import { AuthShell } from "@/components/auth/auth-shell";
import PromoAdmin, { type PromoRow } from "@/components/account/promo-admin";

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
  const [{ data }, { data: shadow }] = await Promise.all([
    supabase.rpc("ha_list_promo_codes"),
    supabase.rpc("ha_shadow_summary"),
  ]);
  const rows = (shadow ?? []) as { rule: string; closed: number; wins: number; avg_net_r: number | null; net_r: number; open_now: number; first_signal: string | null }[];
  const ruleName: Record<string, string> = { F1: "F1 · melawan funding ekstrem (1h)", D2: "D2 · breakout harian + rezim BTC" };
  return <AuthShell wide title="Admin" subtitle="Kode premium dan forward test sinyal.">
    <section className="ha-panel mb-6 overflow-x-auto p-5">
      <h2 className="text-[15px] font-bold">Forward test (mode bayangan)</h2>
      <p className="mt-1 text-[12px] leading-5 text-[var(--ha-muted)]">Aturan kandidat berjalan live tapi tidak terlihat pelanggan. Layak dipromosikan ke sinyal live hanya jika ≥ 50 trade selesai dan rata-rata R bersih (setelah biaya &amp; funding) tetap positif.</p>
      <table className="mt-4 w-full min-w-[620px] text-left text-[13px]">
        <thead className="text-[11px] uppercase tracking-wider text-[var(--ha-faint)]"><tr>{["Aturan", "Selesai", "Menang", "Rata-rata R bersih", "Total R bersih", "Terbuka", "Sejak"].map(h => <th key={h} className="py-2 pr-4">{h}</th>)}</tr></thead>
        <tbody>
          {rows.length === 0 && <tr><td colSpan={7} className="py-4 text-[var(--ha-muted)]">Belum ada sinyal bayangan. Muncul otomatis saat kondisinya terpenuhi.</td></tr>}
          {rows.map(r => <tr key={r.rule} className="border-t border-[var(--ha-line)]">
            <td className="py-2.5 pr-4 font-semibold">{ruleName[r.rule] ?? r.rule}</td>
            <td className="py-2.5 pr-4 tabular-nums">{r.closed}/50</td>
            <td className="py-2.5 pr-4 tabular-nums">{r.wins}</td>
            <td className={"py-2.5 pr-4 tabular-nums " + ((r.avg_net_r ?? 0) > 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{r.avg_net_r === null ? "—" : `${r.avg_net_r > 0 ? "+" : ""}${Number(r.avg_net_r).toFixed(3)}R`}</td>
            <td className="py-2.5 pr-4 tabular-nums">{Number(r.net_r).toFixed(2)}R</td>
            <td className="py-2.5 pr-4 tabular-nums">{r.open_now}</td>
            <td className="py-2.5 pr-4 text-[var(--ha-muted)]">{r.first_signal ? new Date(r.first_signal).toLocaleDateString("id-ID") : "—"}</td>
          </tr>)}
        </tbody>
      </table>
    </section>
    <h2 className="mb-3 text-[15px] font-bold">Kode premium</h2>
    <PromoAdmin initial={(data ?? []) as PromoRow[]}/>
  </AuthShell>;
}
