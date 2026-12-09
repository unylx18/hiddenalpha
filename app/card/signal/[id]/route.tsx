import { ImageResponse } from "next/og";
import { getClosedSignals } from "@/lib/track-record";
import { getBybitKlines } from "@/lib/market-data/bybit";
import { getBybitTimeframe } from "@/lib/market-data/config/timeframes";
import { ENGINES, isGoldEngine, isLiveEngine } from "@/lib/trading/v2/signal-feed";
import { JOURNEY, journey } from "@/lib/trading/v2/stake";

export const runtime = "nodejs";
export const revalidate = 3600;

const TF_MS: Record<string, number> = { "5m": 3e5, "15m": 9e5, "1h": 36e5, "4h": 144e5, "1d": 864e5 };
const money = (v: number) => `${v < 0 ? "-" : v > 0 ? "+" : ""}$${Math.round(Math.abs(v)).toLocaleString("en-US")}`;
const px = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: v >= 1000 ? 2 : v >= 10 ? 3 : v >= 1 ? 4 : 6 });

/**
 * Share card (1080×1080 PNG) for a finished signal: coin, result in the $30,000 journey, price move
 * and a mini chart of the trade. Public, because closed signals are public on the track record.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const rows = await getClosedSignals();
  if (rows === null) return new Response("Trade history unavailable", { status: 503 });
  const hit = rows.find(r => r.id === id && isLiveEngine(r.engine ?? "alpha-v1"));
  if (!hit || !hit.closed_at) return new Response("Not found", { status: 404 });
  // Crypto and gold each have their own $30,000 journey.
  const gold = isGoldEngine(hit.engine ?? "");
  const live = rows.filter(r => isLiveEngine(r.engine ?? "alpha-v1") && isGoldEngine(r.engine ?? "") === gold);
  const s = { ...hit, closed_at: hit.closed_at };

  const j = journey(live.map(r => ({ id: r.id, resultR: r.result_r === null ? null : Number(r.result_r), filledAt: r.filled_at ?? r.signal_at, closedAt: r.closed_at })));
  const usd = j.byId.get(s.id) ?? 0, win = usd > 0;
  const long = s.side === "LONG", dir = long ? 1 : -1;
  const entry = Number(s.entry), exit = Number(s.exit_price ?? s.entry);
  const move = (dir * (exit - entry) / entry) * 100;
  const hours = (Date.parse(s.closed_at) - Date.parse(s.signal_at)) / 36e5;
  const held = hours < 24 ? `${Math.max(1, Math.round(hours))} jam` : `${Math.round(hours / 24)} hari`;
  const base = s.symbol.replace(/USDT$/, "");
  const cat = ENGINES[s.engine ?? ""]?.name ?? s.timeframe;

  // Mini chart: closes from a little before the signal to the exit.
  let path = "", entryY = 0;
  const W = 920, H = 300;
  try {
    const step = TF_MS[s.timeframe] ?? 36e5;
    const from = Date.parse(s.signal_at) - 30 * step, to = Date.parse(s.closed_at) + 4 * step;
    const bars = Math.min(400, Math.max(40, Math.ceil((to - from) / step)));
    const k = (await getBybitKlines(s.symbol, getBybitTimeframe(s.timeframe), bars, to, AbortSignal.timeout(6000)))
      .filter(x => x.openTime >= from).sort((a, b) => a.openTime - b.openTime).map(x => Number(x.close));
    if (k.length > 5) {
      const lo = Math.min(...k, entry, exit), hi = Math.max(...k, entry, exit), span = hi - lo || 1;
      const y = (v: number) => H - 12 - ((v - lo) / span) * (H - 24);
      path = k.map((v, i) => `${i ? "L" : "M"}${((i / (k.length - 1)) * W).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
      entryY = y(entry);
    }
  } catch { /* the card still renders without the chart */ }

  const green = "#1fc47f", red = "#f0445a", cyan = "#22c8f5";
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: "64px 80px",
      background: win ? "radial-gradient(circle at 20% 0%, #0b3a2a 0%, #04121c 55%)" : "linear-gradient(160deg, #04121c 0%, #061a29 100%)",
      color: "#e9f7ff", fontFamily: "sans-serif" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ width: 52, height: 52, borderRadius: 12, border: `4px solid ${cyan}`, display: "flex", alignItems: "center", justifyContent: "center", gap: 5 }}>
            <div style={{ width: 7, height: 18, background: "#e5303c", borderRadius: 2 }}/>
            <div style={{ width: 7, height: 28, background: "#0aa2ec", borderRadius: 2 }}/>
            <div style={{ width: 7, height: 22, background: "#0e9a5c", borderRadius: 2 }}/>
          </div>
          <div style={{ fontSize: 32, fontWeight: 800, display: "flex" }}>Hidden&nbsp;<span style={{ color: cyan }}>Alpha</span></div>
        </div>
        <div style={{ display: "flex", fontSize: 24, color: "#8eb2c5", border: "2px solid #23415a", borderRadius: 999, padding: "8px 20px" }}>{cat}</div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 20, marginTop: 56 }}>
        <div style={{ fontSize: 64, fontWeight: 800, display: "flex" }}>{base}<span style={{ color: "#5f7d92" }}>/USDT</span></div>
        <div style={{ display: "flex", fontSize: 28, fontWeight: 800, padding: "6px 16px", borderRadius: 10, background: long ? "rgba(31,196,127,.18)" : "rgba(240,68,90,.18)", color: long ? green : red }}>{s.side}</div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", marginTop: 18 }}>
        <div style={{ fontSize: 30, color: win ? "#8ff0c4" : "#8eb2c5", display: "flex" }}>{win ? "PROFIT" : "Hasil"}</div>
        <div style={{ fontSize: 150, fontWeight: 800, lineHeight: 1, letterSpacing: -4, color: win ? green : "#c9d4de", display: "flex" }}>{money(usd)}</div>
        <div style={{ fontSize: 30, color: "#a9c2d2", marginTop: 14, display: "flex" }}>
          {`${move >= 0 ? "+" : ""}${move.toFixed(2)}% harga · entry ${px(entry)} → exit ${px(exit)} · ${held}`}
        </div>
      </div>

      <div style={{ display: "flex", marginTop: 34, height: H, width: W }}>
        {path ? <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          <line x1="0" x2={W} y1={entryY} y2={entryY} stroke={cyan} strokeWidth="2" strokeDasharray="8 8"/>
          <path d={path} fill="none" stroke={win ? green : "#8eb2c5"} strokeWidth="5" strokeLinejoin="round" strokeLinecap="round"/>
        </svg> : <div style={{ display: "flex" }}/>}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginTop: "auto" }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 26, color: "#8eb2c5", display: "flex" }}>{`Journey $${JOURNEY.start.toLocaleString("en-US")} sekarang`}</div>
          <div style={{ fontSize: 44, fontWeight: 800, display: "flex", color: j.pnl >= 0 ? green : "#e9f7ff" }}>{`$${Math.round(j.equity).toLocaleString("en-US")}`}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
          <div style={{ fontSize: 26, color: cyan, display: "flex" }}>hiddenalpha.vercel.app</div>
          <div style={{ fontSize: 18, color: "#5f7d92", display: "flex" }}>{`Simulasi, risiko ${JOURNEY.riskPct}% per sinyal, sebelum biaya. Bukan saran keuangan.`}</div>
        </div>
      </div>
    </div>,
    { width: 1080, height: 1080 },
  );
}
