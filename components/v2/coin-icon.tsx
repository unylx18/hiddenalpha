"use client";

import { useState } from "react";
import { symbolHue } from "@/lib/trading/v2/market-pulse";

/**
 * Coin logo from the open-source cryptocurrency-icons set (CC0), with a clean
 * monogram fallback for coins that are not in the set.
 */
export default function CoinIcon({ symbol, size = 28 }: { symbol: string; size?: number }) {
  const base = (symbol.endsWith("USDT") ? symbol.slice(0, -4) : symbol).replace(/^1000+/, "").replace(/^10+(?=[A-Z])/, "");
  const [failed, setFailed] = useState(false);
  const hue = symbolHue(base);
  if (failed || !base) {
    return <span aria-hidden="true" style={{ width: size, height: size, fontSize: Math.round(size * 0.38), background: `hsl(${hue} 55% 18%)`, color: `hsl(${hue} 85% 72%)`, boxShadow: `inset 0 0 0 1px hsl(${hue} 60% 35% / .6)` }}
      className="inline-flex shrink-0 items-center justify-center rounded-full font-bold leading-none tracking-tight">
      {base.slice(0, base.length > 3 ? 2 : 3)}
    </span>;
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`https://cdn.jsdelivr.net/gh/spothq/cryptocurrency-icons@master/svg/color/${base.toLowerCase()}.svg`}
    alt="" width={size} height={size} loading="lazy" decoding="async" onError={() => setFailed(true)}
    className="inline-block shrink-0 rounded-full bg-[var(--ha-raised)]"/>;
}
