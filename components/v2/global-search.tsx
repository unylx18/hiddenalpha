"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Search, X } from "lucide-react";
import { CRYPTO_SYMBOLS, FOREX_SYMBOLS } from "@/lib/trading/v2/symbol-registry";
import { decodeTerminalLink, parseTerminalPrefs, TERMINAL_PREFS_KEY } from "@/lib/trading/v2/terminal-preferences";
import { formatPrice } from "@/lib/trading/v2/market-pulse";
import { getInstrument } from "./instruments";
import { useUniverse } from "./use-universe";
import CoinIcon from "./coin-icon";
import { useI18n } from "@/components/i18n/provider";

const norm = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, "");
const FALLBACK = [...CRYPTO_SYMBOLS, "XAUUSDT", "XAGUSDT", ...FOREX_SYMBOLS.filter(s => s !== "XAUUSD")];
const ALIASES: Record<string, string> = { XAUUSDT: "Gold Emas XAUUSD", XAGUSDT: "Silver Perak XAGUSD" };

export default function GlobalSearch() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const universe = useUniverse(open);
  const q = norm(query);
  const results = useMemo(() => {
    const pages = [
      [t.nav.radar, "/radar", "radar market heatmap pasar"],
      [t.nav.terminal, "/terminal", "terminal chart trading"],
      [t.nav.signal, "/signals", "signal sinyal signals"],
      [t.nav.news, "/news", "news berita daily brief macro market update"],
      [t.nav.outlook, "/outlook", "outlook prospek"],
      [t.nav.calendar, "/calendar", "kalender ekonomi berita news fomc cpi nfp"],
      [t.nav.gold, "/signals?cat=gold", "gold emas xau xauusd scalping grid sinyal"],
      [t.nav.analyst, "/analyst", "analyst analis chat"],
      [t.nav.guide, "/guide", "guide panduan tutorial onboarding belajar istilah kamus glossary bantuan help cara"],
      [t.nav.course, "/course", "course kursus belajar"],
      [t.nav.journal, "/journal", "journal jurnal"],
      [t.nav.portfolio, "/portfolio", "portfolio portofolio"],
      [t.nav.risk, "/risk", "risk calculator kalkulator"],
      [t.nav.accountPlan, "/account", "account akun settings"],
    ] as const;
    const pageHits = pages.filter(([name, , aliases]) => !q || norm(name + aliases).includes(q))
      .map(([name, href]) => ({ key: href, name, href, symbol: null as string | null }));
    const ids = [...new Set([...FALLBACK, ...universe.rows.map(row => row.symbol)])];
    const symbols = q ? ids.filter(id => norm(id + getInstrument(id).name + (ALIASES[id] ?? "")).includes(q))
      .sort((a,b) => Number(!a.startsWith(q)) - Number(!b.startsWith(q)) || Number(a !== q && a !== q + "USDT") - Number(b !== q && b !== q + "USDT")).slice(0,12)
      : ["BTCUSDT","ETHUSDT","SOLUSDT","XAUUSDT"];
    const markets = symbols.map(symbol => ({ key: symbol, name: symbol, href: "/terminal", symbol }));
    return [...markets, ...pageHits];
  }, [q, universe.rows, t]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target instanceof HTMLElement ? e.target : null;
      const typing = el && (el.isContentEditable || ["INPUT","TEXTAREA","SELECT"].includes(el.tagName));
      if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") || (e.key === "/" && !typing)) {
        e.preventDefault(); setOpen(true);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    const d = dialog.current;
    if (open && d && !d.open) { d.showModal(); input.current?.focus(); }
    else if (!open && d?.open) d.close();
  }, [open]);

  function close() { setOpen(false); setQuery(""); setSelected(0); }
  function choose(item: typeof results[number]) {
    close();
    if (!item.symbol) { router.push(item.href); return; }
    let tf = "1h";
    try {
      const saved = parseTerminalPrefs(window.localStorage.getItem(TERMINAL_PREFS_KEY));
      tf = (window.location.pathname === "/terminal" ? decodeTerminalLink(window.location.search)?.timeframe : null) ?? saved?.timeframe ?? "1h";
    } catch { /* keep default */ }
    // Terminal reads its deep link on mount; reload also handles choosing a different market on Terminal itself.
    window.location.assign("/terminal?" + new URLSearchParams({ symbol: item.symbol, tf }).toString());
  }

  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label={t.search.open} aria-haspopup="dialog"
      className="flex min-w-0 items-center gap-2 rounded-lg border border-[var(--ha-line)] bg-[var(--ha-surface)] px-2.5 py-2 text-[var(--ha-muted)] hover:border-[var(--ha-cyan)] lg:w-72">
      <Search size={16} className="shrink-0"/><span className="hidden min-[380px]:inline truncate text-[12px]">{t.search.placeholderButton}</span>
      <kbd className="ml-auto hidden rounded border border-[var(--ha-line)] px-1 text-[10px] lg:inline">⌘K</kbd>
    </button>
    <dialog ref={dialog} onCancel={e => { e.preventDefault(); close(); }} onClose={close} onClick={e => { if (e.target === e.currentTarget) close(); }}
      aria-label={t.search.dialog} className="fixed inset-x-0 top-[8dvh] mx-auto m-0 w-[calc(100%_-_24px)] max-w-lg rounded-2xl border border-[var(--ha-line-strong)] bg-[var(--ha-panel-2)] p-0 text-[var(--ha-ink)] shadow-2xl backdrop:bg-black/70">
      <div className="flex items-center gap-2 border-b border-[var(--ha-line)] p-3">
        <Search size={19} className="shrink-0 text-[var(--ha-cyan)]"/>
        <input ref={input} value={query} onChange={e => { setQuery(e.target.value); setSelected(0); }} placeholder={t.search.placeholder} aria-label={t.search.input}
          onKeyDown={e => {
            if (e.key === "ArrowDown") { e.preventDefault(); setSelected(i => Math.min(i+1, Math.max(0,results.length-1))); }
            if (e.key === "ArrowUp") { e.preventDefault(); setSelected(i => Math.max(0,i-1)); }
            if (e.key === "Enter" && results.length) { e.preventDefault(); choose(results[Math.min(selected,results.length-1)]); }
          }} className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-[var(--ha-faint)]"/>
        <button type="button" onClick={close} aria-label={t.search.close} className="rounded-lg p-2 text-[var(--ha-muted)] hover:bg-[var(--ha-raised)]"><X size={18}/></button>
      </div>
      <div className="max-h-[62dvh] overflow-y-auto p-2">
        {results.map((item,i) => {
          const row = item.symbol ? universe.rows.find(r => r.symbol === item.symbol) : null;
          return <button key={item.key} type="button" onClick={() => choose(item)} className={"flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[13px] " + (i === selected ? "bg-[var(--ha-cyan-soft)]" : "hover:bg-[var(--ha-raised)]")}>
            {item.symbol ? <CoinIcon symbol={item.symbol} size={25}/> : <ArrowUpRight size={18} className="text-[var(--ha-faint)]"/>}
            <span className="min-w-0 flex-1"><span className="block font-semibold">{item.name}</span><span className="block truncate text-[11px] text-[var(--ha-faint)]">{item.symbol ? (ALIASES[item.symbol] ?? getInstrument(item.symbol).name) : t.search.page}</span></span>
            {row && <span className="text-right tabular-nums">{formatPrice(row.price)}<span className={"block text-[11px] " + (row.change24h >= 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{row.change24h >= 0 ? "+" : ""}{row.change24h.toFixed(2)}%</span></span>}
          </button>;
        })}
        {!results.length && <p className="p-4 text-center text-[12px] text-[var(--ha-faint)]">{universe.loading ? t.search.loading : universe.error ? t.search.unavailable : t.search.empty}</p>}
      </div>
    </dialog>
  </>;
}
