"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { LogOut } from "lucide-react";
import { useAccount } from "@/components/account/account-context";
import { useI18n } from "@/components/i18n/provider";

/** Account and log out, on every app page. The sidebar card is easy to miss. */
export default function UserMenu() {
  const account = useAccount();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointer(e: PointerEvent) {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!account) return null;
  const label = account.displayName || account.email;
  const initial = (label.trim()[0] || "?").toUpperCase();

  return <div ref={root} className="relative shrink-0">
    <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={t.nav.accountMenu}
      onClick={() => setOpen(v => !v)}
      className="grid h-9 w-9 place-items-center rounded-full border border-[var(--ha-line-strong)] bg-[var(--ha-raised)] text-[13px] font-bold text-[var(--ha-ink)]">
      {initial}
    </button>
    {open && <div role="menu" className="absolute right-0 top-11 z-50 w-56 rounded-xl border border-[var(--ha-line-strong)] bg-[var(--ha-panel)] p-1.5 shadow-[0_20px_50px_-24px_rgba(0,0,0,.8)]">
      <p className="truncate px-2.5 py-2 text-[12px] text-[var(--ha-muted)]" title={account.email}>{label}</p>
      <Link role="menuitem" href="/guide" onClick={() => setOpen(false)}
        className="block rounded-lg px-2.5 py-2 text-[13px] font-semibold text-[var(--ha-ink)] hover:bg-[var(--ha-raised)]">{t.nav.guide}</Link>
      <Link role="menuitem" href="/account" onClick={() => setOpen(false)}
        className="block rounded-lg px-2.5 py-2 text-[13px] font-semibold text-[var(--ha-ink)] hover:bg-[var(--ha-raised)]">{t.nav.account}</Link>
      <Link role="menuitem" href="/billing" onClick={() => setOpen(false)}
        className="block rounded-lg px-2.5 py-2 text-[13px] font-semibold text-[var(--ha-ink)] hover:bg-[var(--ha-raised)]">{t.nav.billing}</Link>
      <form action="/auth/signout" method="post">
        <button type="submit" role="menuitem"
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px]! font-semibold! text-[var(--ha-bear)] hover:bg-[var(--ha-raised)]">
          <LogOut size={14}/> {t.nav.logOut}
        </button>
      </form>
    </div>}
  </div>;
}
