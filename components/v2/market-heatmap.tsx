"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "@/components/i18n/provider";
import { squarify } from "@/lib/trading/v2/treemap";
import { compactUsd, type RadarRow } from "@/lib/trading/v2/market-pulse";

const pct = (v: number, d = 2) => `${v > 0 ? "+" : ""}${v.toFixed(d)}%`;

/** Tile colour from the 24h change: deeper green/red the bigger the move (saturates at ±8%). */
export function heat(change: number) {
  const m = Math.min(1, Math.abs(change) / 8);
  if (Math.abs(change) < 0.05) return "hsl(205 30% 14%)";
  return change > 0 ? `hsl(152 ${45 + 25 * m}% ${13 + 17 * m}%)` : `hsl(355 ${45 + 30 * m}% ${14 + 18 * m}%)`;
}

/**
 * Treemap of the most traded pairs: size = 24h volume, colour = 24h change.
 * `marks` highlights symbols (e.g. coins with an active signal) with a ring and a side badge.
 */
export default function MarketHeatmap({ rows, onOpen, marks, limit = 40, className = "h-[340px] md:h-[400px]" }: {
  rows: RadarRow[]; onOpen: (symbol: string) => void; marks?: Map<string, "LONG" | "SHORT">; limit?: number; className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const { t } = useI18n();
  const copy = t.radar;
  const tiles = useMemo(() => squarify(rows.slice(0, limit), r => Math.sqrt(r.turnover24h), { x: 0, y: 0, w: box.w, h: box.h }), [rows, box, limit]);
  return <div ref={ref} className={"relative w-full overflow-hidden rounded-xl " + className} role="list" aria-label={copy.heatmapAria(limit)}>
    {!rows.length && <div className="ha-skeleton absolute inset-0"/>}
    {tiles.map(tile => {
      const big = tile.w > 90 && tile.h > 56, mid = tile.w > 54 && tile.h > 34;
      const mark = marks?.get(tile.item.symbol);
      return <button key={tile.item.symbol} type="button" role="listitem" onClick={() => onOpen(tile.item.symbol)}
        title={`${copy.tileTitle(tile.item.base, pct(tile.item.change24h), compactUsd(tile.item.turnover24h))}${mark ? ` · ${copy.tileSignal(mark)}` : ""}`}
        style={{ left: tile.x, top: tile.y, width: tile.w, height: tile.h, background: heat(tile.item.change24h) }}
        className={"absolute flex flex-col items-center justify-center overflow-hidden border text-center transition hover:z-10 hover:brightness-125 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-[var(--ha-cyan)] "
          + (mark ? "z-[1] border-2 border-[var(--ha-cyan)] shadow-[inset_0_0_18px_rgba(34,200,245,.35)]" : "border-[var(--ha-bg)]")}>
        {mark && <span className={"absolute right-1 top-1 rounded px-1 text-[9px] font-bold tracking-wider " + (mark === "LONG" ? "bg-[var(--ha-bull)] text-black" : "bg-[var(--ha-bear)] text-white")}>{mark === "LONG" ? "L" : "S"}</span>}
        {mid && <span className={"font-semibold leading-tight text-white " + (big ? "text-[15px]" : "text-[11px]")}>{tile.item.base}</span>}
        {mid && <span className={"tabular-nums leading-tight text-white/80 " + (big ? "text-[13px]" : "text-[10px]")}>{pct(tile.item.change24h)}</span>}
        {big && tile.h > 84 && <span className="mt-0.5 text-[10px] tabular-nums text-white/55">{compactUsd(tile.item.turnover24h)}</span>}
      </button>;
    })}
  </div>;
}
