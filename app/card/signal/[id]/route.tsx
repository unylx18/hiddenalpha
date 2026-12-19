import { ImageResponse } from "next/og";
import { LogoMark } from "@/components/v2/logo-mark";
import { getClosedSignals } from "@/lib/track-record";
import { getBybitKlines } from "@/lib/market-data/bybit";
import { getBybitTimeframe } from "@/lib/market-data/config/timeframes";
import { isGoldEngine, isLiveEngine } from "@/lib/trading/v2/signal-feed";
import { formatUsd, journey } from "@/lib/trading/v2/stake";
import { strategyAccount } from "@/lib/trading/v2/strategy-account";
import { getStrategyClosedHistory } from "@/lib/trading/v2/strategy-history";
import { dictionary } from "@/lib/i18n/dictionary";
import { getLocale } from "@/lib/i18n/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TF_MS: Record<string, number> = { "1m": 6e4, "3m": 18e4, "5m": 3e5, "15m": 9e5, "30m": 18e5, "1h": 36e5, "2h": 72e5, "4h": 144e5, "6h": 216e5, "12h": 432e5, "1d": 864e5, "1w": 6048e5 };
const px = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: v >= 1000 ? 2 : v >= 10 ? 3 : v >= 1 ? 4 : 6 });

/**
 * Share card (1080×1080 PNG) for a finished signal: coin, result in the $30,000 journey, price move
 * and a mini chart of the trade. Public, because closed signals are public on the track record.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = dictionary[await getLocale()].signal;
  // Telegram's existing v=1 links intentionally use its separate live-only journey.
  const legacyLive = new URL(req.url).searchParams.get("v") === "1";
  const snapshot = legacyLive ? null : await getStrategyClosedHistory();
  const liveRows = legacyLive ? await getClosedSignals() : null;
  if (legacyLive ? liveRows === null : snapshot === null) return new Response("Trade history unavailable", { status: 503 });
  const hit = legacyLive
    ? liveRows!.find(r => r.id === id && isLiveEngine(r.engine ?? "alpha-v1"))
    : snapshot!.closed.find(r => r.id === id);
  if (!hit) return new Response("Not found", { status: 404 });
  // Normalize the public live-only row to the same shape used for model cards.
  const s = "signalAt" in hit
    ? { ...hit, signal_at: hit.signalAt, filled_at: hit.filledAt, closed_at: hit.closedAt, exit_price: hit.exitPrice }
    : hit;
  if (!s.closed_at) return new Response("Not found", { status: 404 });
  const gold = isGoldEngine(s.engine ?? "");
  const model = snapshot ? strategyAccount(snapshot.closed, snapshot.replay) : null;
  const j = model ? (gold ? model.jg : model.jc) : journey(liveRows!.filter(r =>
    isLiveEngine(r.engine ?? "alpha-v1") && isGoldEngine(r.engine ?? "") === gold)
    .map(r => ({ id: r.id, resultR: r.result_r === null ? null : Number(r.result_r), filledAt: r.filled_at ?? r.signal_at, closedAt: r.closed_at })));
  const usd = j.byId.get(s.id);
  if (usd === undefined) return new Response("Result unavailable", { status: 503 });
  const win = usd > 0;
  const long = s.side === "LONG", dir = long ? 1 : -1;
  const entry = Number(s.entry), exit = Number(s.exit_price ?? s.entry);
  const recordedMove = "resultPct" in hit ? hit.resultPct : hit.result_pct;
  const move = recordedMove == null ? (legacyLive ? (dir * (exit - entry) / entry) * 100 : null) : Number(recordedMove);
  const hours = (Date.parse(s.closed_at) - Date.parse(s.filled_at ?? s.signal_at)) / 36e5;
  const held = hours < 24 ? t.hours(Math.max(1, Math.round(hours))) : t.days(Math.max(1, Math.round(hours / 24)));
  const base = s.symbol.replace(/USDT$/, "");
  const cat = gold ? "Gold XAU" : "Crypto";

  // Plot candle closes and recorded fills on the same time/price scale.
  // Trade markers use persisted execution times and prices, never guessed times.
  let path = "", entryY = 0;
  let entryDot: { x: number; y: number } | null = null;
  let exitDot: { x: number; y: number } | null = null;
  const W = 920, H = 300, PAD = 12;
  try {
    const step = TF_MS[s.timeframe];
    if (!step) throw new Error("Unsupported chart timeframe");
    const from = Date.parse(s.signal_at) - 30 * step, to = Date.parse(s.closed_at) + 4 * step;
    const bars = Math.min(400, Math.max(40, Math.ceil((to - from) / step)));
    const k = (await getBybitKlines(s.symbol, getBybitTimeframe(s.timeframe), bars, to, AbortSignal.timeout(6000)))
      .filter(x => x.openTime >= from && x.openTime + step <= to && Number.isFinite(Number(x.close)))
      .sort((a, b) => a.openTime - b.openTime);
    if (k.length > 5) {
      const start = k[0].openTime, end = k[k.length - 1].openTime + step;
      const closes = k.map(c => Number(c.close));
      const lo = Math.min(...closes, entry, exit), hi = Math.max(...closes, entry, exit), span = hi - lo || 1;
      const x = (t: number) => PAD + (t - start) / (end - start) * (W - PAD * 2);
      const y = (v: number) => H - PAD - ((v - lo) / span) * (H - PAD * 2);
      entryY = y(entry);
      const marker = (at: string | null, price: number | null) => {
        if (!at || price === null || !Number.isFinite(price)) return null;
        const t = Date.parse(at);
        return Number.isFinite(t) && t >= start && t <= end ? { x: x(t), y: y(price) } : null;
      };
      entryDot = marker(s.filled_at, entry);
      exitDot = marker(s.closed_at, s.exit_price === null ? null : exit);
      const points = k.map(c => ({ x: x(c.openTime + step), y: y(Number(c.close)) }));
      if (entryDot) points.push(entryDot);
      if (exitDot) points.push(exitDot);
      points.sort((a, b) => a.x - b.x);
      path = points.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    }
  } catch { /* the card still renders without the chart */ }

  const green = "#1fc47f", red = "#f0445a", cyan = "#22c8f5";
  const ink = "#e9f7ff", muted = "#a9c2d2", result = win ? green : "#c9d4de";
  // ImageResponse bundles a regular face; text strokes keep the chosen weights visible in PNG output.
  const bold = (color: string, stroke: number) => ({ fontWeight: 800, color, WebkitTextStroke: `${stroke}px ${color}` });
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: "64px 80px",
      background: win ? "radial-gradient(circle at 20% 0%, #0b3a2a 0%, #04121c 55%)" : "linear-gradient(160deg, #04121c 0%, #061a29 100%)",
      color: "#e9f7ff", fontFamily: "sans-serif" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <LogoMark framed compact size={56} className=""/>
          <div style={{ fontSize: 32, ...bold(ink, 1), display: "flex" }}>Hidden&nbsp;<span style={bold(cyan, 1)}>Alpha</span></div>
        </div>
        <div style={{ display: "flex", fontSize: 24, ...bold(muted, 0.55), border: "2px solid #23415a", borderRadius: 999, padding: "8px 20px" }}>{cat}</div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 20, marginTop: 56 }}>
        <div style={{ fontSize: 64, ...bold(ink, 2), display: "flex" }}>{base}<span style={bold("#87a6bb", 1.5)}>/USDT</span></div>
        <div style={{ display: "flex", fontSize: 28, ...bold(long ? green : red, 0.9), padding: "6px 16px", borderRadius: 10, background: long ? "rgba(31,196,127,.18)" : "rgba(240,68,90,.18)" }}>{s.side}</div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", marginTop: 18 }}>
        <div style={{ fontSize: 30, ...bold(win ? "#8ff0c4" : muted, 0.85), display: "flex" }}>{t.accountPnl}</div>
        <div style={{ fontSize: 150, ...bold(result, 4.2), lineHeight: 1, letterSpacing: -4, display: "flex" }}>{formatUsd(usd)}</div>
        <div style={{ fontSize: 30, ...bold(muted, 0.7), marginTop: 14, display: "flex" }}>
          {`${move === null ? "" : `${move >= 0 ? "+" : ""}${move.toFixed(2)}% ${t.priceWord} · `}${t.entry} ${px(entry)} → ${t.markerExit} ${px(exit)} · ${held}`}
        </div>
      </div>

      <div style={{ display: "flex", marginTop: 34, height: H, width: W }}>
        {path ? <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          <line x1="0" x2={W} y1={entryY} y2={entryY} stroke={cyan} strokeWidth="2" strokeDasharray="8 8"/>
          <path d={path} fill="none" stroke={win ? green : "#8eb2c5"} strokeWidth="5" strokeLinejoin="round" strokeLinecap="round"/>
          {entryDot && <circle cx={entryDot.x} cy={entryDot.y} r="8" fill={cyan} stroke="#04121c" strokeWidth="3"/>}
          {exitDot && <circle cx={exitDot.x} cy={exitDot.y} r="8" fill={win ? green : red} stroke="#04121c" strokeWidth="3"/>}
        </svg> : <div style={{ display: "flex" }}/>}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: "auto", gap: 32 }}>
        <div style={{ display: "flex", fontSize: 36, ...bold(ink, 1.1), letterSpacing: 0.4 }}>Trade With Precision</div>
        <div style={{ fontSize: 26, ...bold(cyan, 0.65), display: "flex" }}>hiddenalpha.vercel.app</div>
      </div>
    </div>,
    { width: 1080, height: 1080, headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}
