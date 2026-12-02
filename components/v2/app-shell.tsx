"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Menu } from "lucide-react";
import { TerminalSidebar, MobileTerminalNav } from "./terminal-navigation";
import { Logo } from "./logo-mark";
import SignalBell from "./signal-bell";

/**
 * One shell for every app page: desktop sidebar, and on mobile a slim top bar
 * (menu, logo, notifications). Page headers sit below it with `top-14 lg:top-0`.
 */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return <div className="flex min-h-screen bg-[var(--ha-bg)] text-[var(--ha-ink)]">
    <TerminalSidebar/>
    <div className="ha-backdrop min-w-0 flex-1">
      <div className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] px-3 backdrop-blur-xl lg:hidden">
        <button type="button" aria-label="Buka navigasi" aria-expanded={open} aria-controls="hiddenalpha-v2-mobile-drawer"
          onClick={() => setOpen(true)}
          className="rounded-lg border border-[var(--ha-line-strong)] p-2 text-[var(--ha-ink)]"><Menu size={18}/></button>
        <Link href="/radar" aria-label="Hidden Alpha"><Logo size={28}/></Link>
        <div className="ml-auto"><SignalBell/></div>
      </div>
      {children}
    </div>
    <MobileTerminalNav open={open} onClose={close}/>
  </div>;
}
