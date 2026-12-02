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
  const { data } = await supabase.rpc("ha_list_promo_codes");
  return <AuthShell wide title="Kode premium" subtitle="Buat kode Pro bulanan, tahunan atau permanen untuk dibagikan.">
    <PromoAdmin initial={(data ?? []) as PromoRow[]}/>
  </AuthShell>;
}
