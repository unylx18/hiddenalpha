"use client";

import { useMemo } from "react";
import { signalProgress, type FeedSignal } from "@/lib/trading/v2/signal-feed";
import { useI18n } from "@/components/i18n/provider";
import { localeTag } from "@/lib/i18n/locale";
import { useUniverse } from "./use-universe";

/** Last prices for the given symbols, from the shared market snapshot (refreshed every 15 s). */
export function useLivePriceSnapshot(symbols: string[]) {
  const u = useUniverse(symbols.length > 0, symbols.length ? 15_000 : 0);
  const key = symbols.join(",");
  const prices = useMemo(() => {
    const want = new Set(key ? key.split(",") : []);
    const m = new Map<string, number>();
    for (const r of u.rows) if (want.has(r.symbol) && r.price > 0) m.set(r.symbol, r.price);
    return m;
  }, [u.rows, key]);
  return { prices, stale: u.stale };
}

export function useLivePrices(symbols: string[]) {
  return useLivePriceSnapshot(symbols).prices;
}

const pctTxt = (v: number, locale: "id" | "en") => `${v > 0 ? "+" : ""}${v.toLocaleString(localeTag(locale), { maximumFractionDigits: 2 })}%`;

/**
 * Live indicator for a running signal: a bar from stop (left) to target (right) with the price
 * marker, or, for trailing trades, the open move and the profit already locked.
 */
export function ProgressMeter({ s, price, large = false }: { s: FeedSignal; price: number; large?: boolean }) {
  const { t, locale } = useI18n();
  const p = signalProgress(s, price);
  if (!p) return null;
  const pct = (v: number) => v.toLocaleString(localeTag(locale), { maximumFractionDigits: 2 });
  if (p.kind === "pending") return <div className={"text-[var(--ha-warn)] " + (large ? "text-[13px]" : "text-[11px]")}>
    {t.signal.progressFromEntry(pct(p.distPct))}
  </div>;
  if (p.kind === "trail") return <div className={large ? "text-[13px]" : "text-[11px]"}>
    <span className={"font-semibold tabular-nums " + (p.movePct >= 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{pctTxt(p.movePct, locale)}</span>
    <span className="text-[var(--ha-faint)]">{t.signal.openMove}</span>
    {p.lockedPct !== null && <span className="text-[var(--ha-bull)]">{t.signal.locked(pctTxt(p.lockedPct, locale))}</span>}
  </div>;
  // 0 = at stop, 0.5 = at entry, 1 = at target.
  const pos = p.toward === "target" ? 0.5 + p.frac / 2 : 0.5 - p.frac / 2;
  const good = p.toward === "target";
  return <div className={large ? "space-y-1.5" : "space-y-1"}>
    <div className={"relative w-full overflow-hidden rounded-full bg-[var(--ha-bg)] " + (large ? "h-2.5" : "h-1.5")}>
      <div className="absolute inset-y-0 left-0 w-1/2 bg-[linear-gradient(90deg,rgba(240,68,90,.55),rgba(240,68,90,.12))]"/>
      <div className="absolute inset-y-0 right-0 w-1/2 bg-[linear-gradient(90deg,rgba(31,196,127,.12),rgba(31,196,127,.6))]"/>
      <div className="absolute inset-y-0 left-1/2 w-px bg-[var(--ha-cyan)]"/>
      <div className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--ha-bg)] bg-white shadow-[0_0_10px_rgba(255,255,255,.6)] transition-[left] duration-700"
        style={{ left: `${Math.max(2, Math.min(98, pos * 100))}%` }}/>
    </div>
    <div className={"flex justify-between tabular-nums " + (large ? "text-[12px]" : "text-[10px]")}>
      <span className="text-[var(--ha-bear)] opacity-80">SL</span>
      <span className={good ? "font-semibold text-[var(--ha-bull)]" : "text-[var(--ha-bear)]"}>
        {t.signal.toward(Math.round(p.frac * 100), good ? t.signal.goalTarget : t.signal.goalStop, pctTxt(p.movePct, locale))}
      </span>
      <span className="text-[var(--ha-bull)] opacity-80">TP</span>
    </div>
  </div>;
}
