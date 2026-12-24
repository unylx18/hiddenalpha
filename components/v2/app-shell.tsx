"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useAccount } from "@/components/account/account-context";
import { syncJournal } from "@/lib/trading/v2/journal-sync";
import { BellRing, BookOpen, LayoutDashboard, Menu, MessageCircle, Newspaper, Radar } from "lucide-react";
import { TerminalSidebar, MobileTerminalNav } from "./terminal-navigation";
import { LogoMark } from "./logo-mark";
import SignalBell from "./signal-bell";
import GlobalSearch from "./global-search";
import UserMenu from "./user-menu";
import { GuideHelp, GuideHint } from "@/components/guide/guide-hint";
import { useI18n } from "@/components/i18n/provider";

/** Thumb-reach tab bar for phones; everything else lives behind "Lainnya". */
function BottomTabs({ onMore }: { onMore: () => void }) {
  const { t } = useI18n();
  const account = useAccount();
  const vvip = account?.membership === "vvip" || account?.isAdmin;
  const tabs = [
    { href: "/radar", label: t.nav.radar, icon: Radar },
    { href: "/terminal", label: t.nav.terminal, icon: LayoutDashboard },
    { href: "/signals", label: t.nav.signal, icon: BellRing },
    { href: "/news", label: t.nav.news, icon: Newspaper },
    vvip
      ? { href: "/analyst", label: t.nav.analyst, icon: MessageCircle }
      : { href: "/journal", label: t.nav.journalShort, icon: BookOpen },
  ];
  const route = usePathname();
  const inTabs = tabs.some(tab => route === tab.href || route.startsWith(tab.href + "/"));
  return <nav aria-label={t.nav.mainNav} className="ha-safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-[var(--ha-line)] bg-[rgba(3,9,15,.94)] backdrop-blur-xl lg:hidden">
    <div className="mx-auto grid h-16 max-w-lg grid-cols-6">
      {tabs.map(({ href, label, icon: Icon }) => {
        const on = route === href || route.startsWith(href + "/");
        return <Link key={href} href={href} aria-current={on ? "page" : undefined}
          className={"relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition " + (on ? "text-[var(--ha-cyan)]" : "text-[var(--ha-faint)] active:text-[var(--ha-ink)]")}>
          {on && <span className="absolute top-0 h-[3px] w-8 rounded-b-full bg-[var(--ha-cyan)]"/>}
          <Icon size={21} strokeWidth={on ? 2.2 : 1.8}/>{label}
        </Link>;
      })}
      <button type="button" onClick={onMore} aria-label={t.nav.moreMenu}
        className={"flex flex-col items-center justify-center gap-1 text-[11px] font-medium " + (inTabs ? "text-[var(--ha-faint)]" : "text-[var(--ha-cyan)]")}>
        <Menu size={21} strokeWidth={1.8}/><span className="text-[11px]">{t.nav.more}</span>
      </button>
    </div>
  </nav>;
}

/**
 * One shell for every app page: desktop sidebar; on phones a slim top bar (logo, notifications)
 * and a bottom tab bar. Page headers sit below the top bar with `top-14 lg:top-0`.
 */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const account = useAccount();
  // Keep this browser's journal copy (read by the dashboard and portfolio) in step with the account.
  useEffect(() => { if (account) void syncJournal().catch(() => null); }, [account]);
  const route = usePathname();
  const pageTitles: Record<string, string> = {
    "/radar": t.nav.radar,
    "/terminal": t.nav.terminal,
    "/signals": t.nav.signal,
    "/analyst": t.nav.analyst,
    "/news": t.nav.news,
    "/outlook": t.nav.outlook,
    "/calendar": t.nav.calendar,
    "/course": t.nav.course,
    "/guide": t.nav.guide,
    "/journal": t.nav.journal,
    "/portfolio": t.nav.portfolio,
    "/risk": t.nav.risk,
    "/account": t.nav.account,
    "/billing": t.nav.billing,
    "/settings": t.nav.settings,
    "/track-record": t.nav.trackRecord,
  };
  const pageTitle = Object.entries(pageTitles).find(
    ([href]) => route === href || route.startsWith(href + "/")
  )?.[1] ?? t.shell.hiddenAlpha;
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return <div className="flex min-h-screen bg-[var(--ha-bg)] text-[var(--ha-ink)]">
    <TerminalSidebar/>
    <div className="ha-backdrop min-w-0 flex-1 pb-[calc(64px+env(safe-area-inset-bottom))] lg:pb-0">
      <div className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] px-3 backdrop-blur-xl lg:relative lg:justify-end lg:px-5">
        <div className="mr-auto flex min-w-0 items-center gap-1.5 lg:hidden">
          <Link href="/radar" aria-label={t.nav.home} className="shrink-0">
            <LogoMark compact framed={false} className="h-9 w-9"/>
          </Link>
          <span className="truncate text-[18px] font-semibold tracking-tight">
            {pageTitle}
          </span>
        </div>
        <GlobalSearch/>
        <div className="shrink-0 lg:hidden"><SignalBell/></div>
        <GuideHelp/>
        <UserMenu/>
      </div>
      <GuideHint/>
      {children}
    </div>
    <BottomTabs onMore={() => setOpen(true)}/>
    <MobileTerminalNav open={open} onClose={close}/>
  </div>;
}
