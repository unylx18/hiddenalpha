"use client";

import { useEffect, useRef } from "react";
import type { SymbolKey } from "./instruments";

/**
 * The TradingView free hosted widget displays chart data only.
 * It is deliberately NEVER used as a market-data API for Hidden Alpha's engine.
 * TradingView's iframe, logo and attribution must not be removed or obscured.
 */
const FOREX_CHART: Record<string, string> = Object.fromEntries(["XAUUSD", "EURUSD", "GBPUSD", "USDJPY", "AUDUSD", "USDCAD", "USDCHF", "NZDUSD", "EURJPY", "GBPJPY"].map(s => [s, `OANDA:${s}`]));
/** TradingView symbol for any USDT perpetual or chart-only forex pair. */
const chartSymbol = (symbol: SymbolKey) => FOREX_CHART[symbol] ?? `BYBIT:${symbol}.P`;

const tvIntervals: Record<string, string> = {
  "1m": "1",
  "3m": "3",
  "5m": "5",
  "15m": "15",
  "1h": "60",
  "4h": "240",
  "1d": "D",
};

export default function TradingViewChart({
  symbol,
  timeframe,
  focus=false,
  className,
}: {
  symbol: SymbolKey;
  timeframe: string;
  focus?: boolean;
  /** Height classes; defaults to the classic terminal sizes. */
  className?: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const widgetSymbol = chartSymbol(symbol);
  const interval = tvIntervals[timeframe.toLowerCase()] ?? "15";

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    host.replaceChildren();

    const container = document.createElement("div");
    container.className = "tradingview-widget-container";
    container.style.height = "100%";
    container.style.width = "100%";

    const slot = document.createElement("div");
    slot.className = "tradingview-widget-container__widget";
    slot.style.height = "calc(100% - 32px)";
    slot.style.width = "100%";
    container.appendChild(slot);

    const attribution = document.createElement("div");
    attribution.className = "tradingview-widget-copyright";
    attribution.style.height = "32px";
    attribution.style.display = "flex";
    attribution.style.alignItems = "center";
    attribution.style.paddingLeft = "8px";
    attribution.style.fontSize = "11px";

    const link = document.createElement("a");
    link.href = "https://www.tradingview.com/";
    link.target = "_blank";
    link.rel = "noopener nofollow";
    link.textContent = "Chart by TradingView";
    link.style.color = "#22c8f5";
    attribution.appendChild(link);
    container.appendChild(attribution);

    // Attach the widget container before the external loader so the script
    // always runs against a connected DOM subtree.
    host.appendChild(container);

    const script = document.createElement("script");
    script.type = "text/javascript";
    script.src = "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js";
    script.async = true;
    // Phones: drop the drawing toolbar and date ranges so the candles get the width.
    const phone = window.matchMedia("(max-width: 767px)").matches;
    script.innerHTML = JSON.stringify({
      autosize: true,
      symbol: widgetSymbol,
      interval,
      timezone: "Asia/Makassar",
      theme: "dark",
      style: "1",
      locale: "id",
      allow_symbol_change: false,
      save_image: false,
      hide_top_toolbar: false,
      hide_side_toolbar: phone,
      hide_legend: false,
      hide_volume: false,
      details: false,
      calendar: false,
      hotlist: false,
      support_host: "https://www.tradingview.com",
      backgroundColor: "#050e17",
      gridColor: "rgba(41,95,124,0.12)",
      withdateranges: !phone,
      studies: [],
    });
    container.appendChild(script);

    return () => {
      host.replaceChildren();
    };
  }, [widgetSymbol, interval]);

  return (
    <div className={className ?? (focus?"relative h-[min(74vh,860px)] min-h-[450px] w-full":"relative h-[365px] w-full md:h-[400px] 2xl:h-[410px]")}>
      <div ref={hostRef} className="absolute inset-0" aria-label={"TradingView chart " + widgetSymbol}/>
      <noscript>JavaScript is required to display the TradingView chart.</noscript>
    </div>
  );
}
