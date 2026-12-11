"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CandlestickSeries, ColorType, LineStyle, createChart, createSeriesMarkers,
  type IChartApi, type ISeriesApi, type IPriceLine, type SeriesMarker, type Time, type UTCTimestamp,
} from "lightweight-charts";
import type { FeedSignal, SignalEvent } from "@/lib/trading/v2/signal-feed";
import { tp1Level } from "@/lib/trading/v2/signal-row";
import { useI18n } from "@/components/i18n/provider";
import type { Dictionary } from "@/lib/i18n/dictionary";

/** Candle length per signal timeframe, in seconds. */
const TF_SEC: Record<string, number> = { "5m": 300, "15m": 900, "1h": 3600, "4h": 14_400, "1d": 86_400 };
/** Chart clock shows WIB (lightweight-charts renders times as UTC). */
const WIB = 7 * 3600;
type Candle = { time: number; open: number; high: number; low: number; close: number };

const decimals = (v: number) => (v >= 1000 ? 2 : v >= 10 ? 3 : v >= 1 ? 4 : 6);

/**
 * Candles of the signal's timeframe with its levels drawn on: entry, stop, target (or the trailing
 * exit), the signal bar and the exit. Updates every 30 s while the signal is live.
 */
function chartMessage(raw: string, copy: Dictionary["signal"]) {
  if (raw === "Pair atau timeframe tidak dikenal") return copy.chartUnknown;
  if (raw === "Data candle sedang tidak tersedia") return copy.chartCandles;
  return copy.chartError;
}

export default function SignalChart({ s, className = "h-[420px] md:h-[520px]" }: { s: FeedSignal; className?: string }) {
  const { t } = useI18n();
  const host = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const markersRef = useRef<ReturnType<typeof createSeriesMarkers<Time>> | null>(null);
  const [error, setError] = useState("");
  const tf = TF_SEC[s.timeframe] ? s.timeframe : "1h";
  const step = TF_SEC[tf];
  const live = s.status === "PENDING" || s.status === "OPEN";

  // Chart and series, once.
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const chart = createChart(el, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#8aa0b3", fontFamily: "Inter, system-ui, sans-serif", fontSize: 11 },
      grid: { vertLines: { color: "rgba(120,150,180,.06)" }, horzLines: { color: "rgba(120,150,180,.06)" } },
      rightPriceScale: { borderColor: "rgba(120,150,180,.18)", scaleMargins: { top: 0.12, bottom: 0.08 } },
      timeScale: { borderColor: "rgba(120,150,180,.18)", timeVisible: tf !== "1d", secondsVisible: false, rightOffset: 6 },
      crosshair: { horzLine: { color: "rgba(34,200,245,.4)" }, vertLine: { color: "rgba(34,200,245,.4)" } },
    });
    const p = decimals(s.entry);
    const series = chart.addSeries(CandlestickSeries, {
      upColor: "#1fc47f", downColor: "#f0445a", borderVisible: false, wickUpColor: "#1fc47f", wickDownColor: "#f0445a",
      priceFormat: { type: "price", precision: p, minMove: Number((10 ** -p).toFixed(p)) },
    });
    chartRef.current = chart; seriesRef.current = series;
    markersRef.current = createSeriesMarkers(series, []);
    return () => { chart.remove(); chartRef.current = null; seriesRef.current = null; markersRef.current = null; };
  }, [tf, s.entry]);

  // Stable across polls when nothing changed, so the chart is not refetched or reframed.
  const evKey = JSON.stringify(s.events);
  const events = useMemo(() => JSON.parse(evKey) as SignalEvent[], [evKey]);
  const tp1 = tp1Level(s);

  // Level lines.
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;
    const lines: IPriceLine[] = [];
    const add = (price: number | null, color: string, title: string, style = LineStyle.Dashed, width: 1 | 2 = 2) => {
      if (price !== null && price > 0) lines.push(series.createPriceLine({ price, color, title, lineStyle: style, lineWidth: width, axisLabelVisible: true }));
    };
    add(s.entry, "#22c8f5", "Entry", LineStyle.Solid);
    add(s.stop, "#f0445a", "SL");
    if (s.takeProfit !== null) add(s.takeProfit, "#1fc47f", "TP");
    if (s.takeProfit === null && s.exitLevel !== null && s.exitLevel !== s.stop) add(s.exitLevel, "#f5b942", "Trailing", LineStyle.Dotted);
    if (s.exitPrice !== null && !live) add(s.exitPrice, "#c9d4de", "Exit", LineStyle.SparseDotted, 1);
    // TP1 (close 50% at +1.5R) while it is still ahead.
    if (tp1 !== null && s.partialPrice === null && live) add(tp1, "#1fc47f", t.signal.tp1Label, LineStyle.Dotted, 1);
    // Gold Grid: stages still waiting, and the running average once a later stage has filled.
    const fills = events.filter(e => e.type === "grid_fill");
    const maxFilled = Math.max(1, ...fills.map(f => f.stage));
    if (live) for (const e of events) if (e.type === "grid_level" && e.stage > maxFilled) add(e.price, "#f5b942", t.signal.stageLabel(e.stage), LineStyle.Dashed, 1);
    const lastFill = fills.at(-1);
    if (lastFill && lastFill.stage > 1) add(lastFill.avg, "#a78bfa", t.signal.avgLabel, LineStyle.Dotted, 1);
    return () => { for (const l of lines) series.removePriceLine(l); };
  }, [s.entry, s.stop, s.takeProfit, s.exitLevel, s.exitPrice, s.partialPrice, tp1, events, live, t.signal]);

  // Candles (and markers), refreshed while the signal is live.
  useEffect(() => {
    let alive = true;
    const signalAt = Math.floor(Date.parse(s.signalAt) / 1000);
    const closedAt = s.closedAt ? Math.floor(Date.parse(s.closedAt) / 1000) : null;
    const end = closedAt ? (closedAt + 40 * step) * 1000 : 0;
    async function load() {
      try {
        const res = await fetch(`/api/v2/market/candles?symbol=${s.symbol}&tf=${tf}&limit=300${end && end < Date.now() ? `&end=${end}` : ""}`, { cache: "no-store" });
        const j = await res.json() as { success: boolean; candles?: Candle[]; error?: string };
        if (!alive) return;
        if (!res.ok || !j.success || !j.candles) throw new Error(j.error || "chart");
        const series = seriesRef.current, chart = chartRef.current;
        if (!series || !chart) return;
        series.setData(j.candles.map(c => ({ ...c, time: (c.time + WIB) as UTCTimestamp })));
        const markers: SeriesMarker<Time>[] = [];
        const barOf = (t: number) => (Math.floor(t / step) * step + WIB) as UTCTimestamp;
        const long = s.side === "LONG";
        // The signal is published at the close of the bar before signal_at.
        markers.push({ time: barOf(signalAt - step), position: long ? "belowBar" : "aboveBar", shape: long ? "arrowUp" : "arrowDown", color: "#22c8f5", text: s.side });
        if (closedAt) {
          const win = (s.resultR ?? 0) > 0;
          markers.push({ time: barOf(closedAt - 1), position: long ? "aboveBar" : "belowBar", shape: "circle", color: win ? "#1fc47f" : "#f0445a", text: win ? t.signal.profit : t.signal.markerExit });
        }
        // TP1 and each later grid stage, on the candle where they happened.
        if (s.partialAt) markers.push({ time: barOf(Math.floor(Date.parse(s.partialAt) / 1000) - 1), position: long ? "aboveBar" : "belowBar", shape: "square", color: "#1fc47f", text: t.signal.tp1Label });
        for (const e of events) if (e.type === "grid_fill" && e.stage > 1)
          markers.push({ time: barOf(Math.floor(Date.parse(e.at) / 1000) - 1), position: long ? "belowBar" : "aboveBar", shape: long ? "arrowUp" : "arrowDown", color: "#f5b942", text: `${t.signal.stageLabel(e.stage)} +${e.units}` });
        markers.sort((a, b) => Number(a.time) - Number(b.time));
        markersRef.current?.setMarkers(markers);
        setError("");
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "chart");
      }
    }
    void load().then(() => {
      // Frame the trade: from ~60 bars before the signal to the latest bar.
      const chart = chartRef.current;
      if (chart && seriesRef.current?.data().length) chart.timeScale().setVisibleRange({ from: (signalAt - 60 * step + WIB) as UTCTimestamp, to: ((closedAt ?? Math.floor(Date.now() / 1000)) + 8 * step + WIB) as UTCTimestamp });
    });
    const timer = live ? window.setInterval(load, 30_000) : undefined;
    return () => { alive = false; if (timer) window.clearInterval(timer); };
  }, [s.symbol, s.signalAt, s.closedAt, s.side, s.resultR, s.partialAt, events, tf, step, live, t.signal]);

  return <div className={"relative w-full " + className}>
    <div ref={host} className="absolute inset-0"/>
    {error && <p className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-[13px] text-[var(--ha-muted)]">{chartMessage(error, t.signal)}</p>}
  </div>;
}
