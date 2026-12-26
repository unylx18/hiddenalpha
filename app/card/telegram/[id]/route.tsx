import { ImageResponse } from "next/og";
import { LogoMark } from "@/components/v2/logo-mark";
import { createAdminClient } from "@/lib/supabase/admin";
import { getBybitKlines } from "@/lib/market-data/bybit";
import { getBybitTimeframe } from "@/lib/market-data/config/timeframes";
import { isGoldEngine } from "@/lib/trading/v2/signal-feed";
import { tp1Level } from "@/lib/trading/v2/signal-row";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const KINDS = ["new", "open", "tp1", "be", "win", "loss", "flat", "expired"] as const;
type Kind = (typeof KINDS)[number];
const TF_MS: Record<string, number> = { "5m": 3e5, "15m": 9e5, "30m": 18e5, "1h": 36e5, "4h": 144e5, "1d": 864e5 };
const GREEN = "#1fc47f", RED = "#f0445a", CYAN = "#22c8f5", AMBER = "#f5b942", INK = "#e9f7ff", MUTED = "#a9c2d2";
const LOOK: Record<Kind, { label: string; color: string; bg: string }> = {
  new: { label: "SINYAL BARU", color: CYAN, bg: "#0a3450" },
  open: { label: "ENTRY TERISI", color: CYAN, bg: "#0a3450" },
  tp1: { label: "TP1 KENA", color: GREEN, bg: "#0b3a2a" },
  be: { label: "STOP DI BREAKEVEN", color: AMBER, bg: "#3a2d0b" },
  win: { label: "PROFIT", color: GREEN, bg: "#0b3a2a" },
  loss: { label: "STOP LOSS", color: RED, bg: "#3a0f1a" },
  flat: { label: "DITUTUP", color: AMBER, bg: "#3a2d0b" },
  expired: { label: "BATAL", color: MUTED, bg: "#13283a" },
};
const px = (v: number) => { const d = v >= 1000 ? 1 : v >= 10 ? 2 : v >= 1 ? 4 : 5; return v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }); };
const num = (v: unknown) => v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v);

/**
 * Picture for the Telegram bot, for any state of a signal. Running signals are paid content, so this
 * answers only the bot, which forwards the database's cron secret. Everyone else gets a 404.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const kind = new URL(req.url).searchParams.get("k") as Kind;
  const secret = req.headers.get("x-cron-secret") ?? "";
  const missing = () => new Response("Not found", { status: 404 });
  if (secret.length < 32 || !KINDS.includes(kind) || !/^[0-9a-f-]{36}$/i.test(id)) return missing();
  const db = createAdminClient();
  const allowed = await db.rpc("ha_verify_cron_secret", { p_secret: secret });
  if (allowed.data !== true) return missing();
  const { data: s } = await db.from("ha_signals")
    .select("symbol,side,engine,tier,timeframe,entry,stop,take_profit,current_stop,signal_at,filled_at,closed_at,partial_price,partial_at,stop_updated_at,exit_price,result_pct,result_r")
    .eq("id", id).eq("source", "live").maybeSingle();
  if (!s) return missing();

  const long = s.side === "LONG", entry = Number(s.entry), stop = Number(s.stop), exit = num(s.exit_price);
  const closed = ["win", "loss", "flat"].includes(kind);
  const tp1 = tp1Level({ engine: s.engine, side: s.side, entry, stop }), target = num(s.partial_price) ?? num(s.take_profit) ?? tp1;
  const pct = (p: number) => ((long ? 1 : -1) * (p - entry) / entry) * 100;
  const signed = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(2)}%`;
  const big = closed ? signed(num(s.result_pct) ?? 0) : kind === "tp1" && target !== null ? signed(pct(target)) : px(entry);
  const small = closed ? `${(num(s.result_r) ?? 0) > 0 ? "+" : ""}${(num(s.result_r) ?? 0).toFixed(2)}R` : kind === "tp1" ? "Setengah posisi diamankan" : kind === "be" ? "Sisa posisi tanpa risiko harga" : kind === "expired" ? "Entry tidak tersentuh" : "Harga entry";
  const look = LOOK[kind];
  // A finished signal can stand in for an earlier state, so the chart stops where that state happened.
  const at = Date.parse((closed || kind === "expired" ? s.closed_at : kind === "tp1" ? s.partial_at ?? s.closed_at : kind === "be" ? s.stop_updated_at ?? s.closed_at : kind === "open" ? s.filled_at : s.signal_at) ?? "") || Date.now();

  const W = 920, H = 380, R = 132;
  let candles: { x: number; w: number; o: number; c: number; h: number; l: number; up: boolean }[] = [];
  let y = (v: number) => v;
  const lines = [
    { v: entry, color: CYAN, name: "Entry" },
    { v: kind === "be" ? num(s.current_stop) ?? entry : stop, color: RED, name: "Stop" },
    ...(closed && exit !== null ? [{ v: exit, color: look.color, name: "Keluar" }] : target !== null ? [{ v: target, color: GREEN, name: "TP" }] : []),
  ];
  try {
    const step = TF_MS[s.timeframe];
    if (!step) throw new Error("timeframe");
    const from = Date.parse(s.signal_at) - 28 * step;
    const want = Math.min(200, Math.max(40, Math.ceil((at - from) / step) + 2));
    const k = (await getBybitKlines(s.symbol, getBybitTimeframe(s.timeframe), want, at + step, AbortSignal.timeout(6000)))
      .filter(c => c.openTime <= at).sort((a, b) => a.openTime - b.openTime).slice(-60)
      .map(c => ({ o: +c.open, h: +c.high, l: +c.low, c: +c.close }));
    if (k.length > 5) {
      const lo = Math.min(...k.map(c => c.l), ...lines.map(l => l.v)), hi = Math.max(...k.map(c => c.h), ...lines.map(l => l.v)), span = hi - lo || 1;
      y = v => 14 + (hi - v) / span * (H - 28);
      const w = (W - R) / k.length;
      candles = k.map((c, i) => ({ x: i * w, w, o: y(c.o), c: y(c.c), h: y(c.h), l: y(c.l), up: c.c >= c.o }));
    }
  } catch { /* the card still renders without the chart */ }
  // Keep price tags readable when two levels are close together.
  const tags = lines.map(l => ({ ...l, y: y(l.v), ty: y(l.v) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < tags.length; i++) if (tags[i].ty - tags[i - 1].ty < 52) tags[i].ty = tags[i - 1].ty + 52;
  const over = tags.length ? tags[tags.length - 1].ty - (H - 26) : 0;
  if (over > 0) for (const t of tags) t.ty -= over;

  const bold = (color: string, stroke: number) => ({ fontWeight: 800, color, WebkitTextStroke: `${stroke}px ${color}` });
  const tier = s.tier === "vvip" ? "VVIP" : "VIP";
  const risk = Math.abs(entry - stop) / entry * 100;
  const cells = [["Entry", px(entry)], ["Stop awal", `${px(stop)}`], closed && exit !== null ? ["Keluar", px(exit)] : ["Jarak stop", `${risk.toFixed(2)}%`]];
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: "56px 80px", fontFamily: "sans-serif", color: INK,
      background: `radial-gradient(circle at 15% 0%, ${look.bg} 0%, #04121c 60%)` }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <LogoMark framed compact size={52} className=""/>
          <div style={{ display: "flex", fontSize: 30, ...bold(INK, 1) }}>Hidden&nbsp;<span style={bold(CYAN, 1)}>Alpha</span></div>
        </div>
        <div style={{ display: "flex", gap: 12 }}>
          <div style={{ display: "flex", fontSize: 24, ...bold(MUTED, 0.5), border: "2px solid #23415a", borderRadius: 999, padding: "8px 20px" }}>{isGoldEngine(s.engine) ? "Gold XAU" : "Crypto"}</div>
          <div style={{ display: "flex", fontSize: 24, ...bold(tier === "VVIP" ? AMBER : CYAN, 0.6), border: `2px solid ${tier === "VVIP" ? AMBER : CYAN}`, borderRadius: 999, padding: "8px 20px" }}>{tier}</div>
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 44 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div style={{ display: "flex", fontSize: 68, ...bold(INK, 2) }}>{s.symbol.replace(/USDT$/, "")}</div>
          <div style={{ display: "flex", fontSize: 28, ...bold(long ? GREEN : RED, 0.9), padding: "8px 18px", borderRadius: 10, background: long ? "rgba(31,196,127,.18)" : "rgba(240,68,90,.18)" }}>{s.side}</div>
        </div>
        <div style={{ display: "flex", fontSize: 28, ...bold(look.color, 0.9), padding: "10px 22px", borderRadius: 12, border: `3px solid ${look.color}` }}>{look.label}</div>
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 24, marginTop: 14 }}>
        <div style={{ display: "flex", fontSize: 118, ...bold(closed || kind === "tp1" ? look.color : INK, 3.4), letterSpacing: -3 }}>{big}</div>
        <div style={{ display: "flex", fontSize: 32, ...bold(MUTED, 0.7) }}>{small}</div>
      </div>
      <div style={{ display: "flex", position: "relative", marginTop: 20, width: W, height: H }}>
        {candles.length > 0 && <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          {tags.map(t => <line key={t.name} x1="0" x2={W - R} y1={t.y} y2={t.y} stroke={t.color} strokeWidth="2.5" strokeDasharray="9 8"/>)}
          {candles.map((c, i) => <line key={`w${i}`} x1={c.x + c.w / 2} x2={c.x + c.w / 2} y1={c.h} y2={c.l} stroke={c.up ? GREEN : RED} strokeWidth="2"/>)}
          {candles.map((c, i) => <rect key={`b${i}`} x={c.x + c.w * 0.18} width={c.w * 0.64} y={Math.min(c.o, c.c)} height={Math.max(2, Math.abs(c.c - c.o))} fill={c.up ? GREEN : RED}/>)}
        </svg>}
        {candles.length > 0 && tags.map(t => <div key={t.name} style={{ position: "absolute", left: W - R + 8, top: t.ty - 24, display: "flex", flexDirection: "column", width: R - 8 }}>
          <div style={{ display: "flex", fontSize: 17, color: MUTED }}>{t.name}</div>
          <div style={{ display: "flex", fontSize: 23, ...bold(t.color, 0.6) }}>{px(t.v)}</div>
        </div>)}
      </div>
      <div style={{ display: "flex", gap: 18, marginTop: "auto" }}>
        {cells.map(([k, v]) => <div key={k} style={{ display: "flex", flexDirection: "column", flex: 1, padding: "18px 24px", borderRadius: 16, background: "rgba(255,255,255,.05)", border: "1px solid #1c3a50" }}>
          <div style={{ display: "flex", fontSize: 22, color: MUTED }}>{k}</div>
          <div style={{ display: "flex", fontSize: 36, marginTop: 4, ...bold(INK, 0.9) }}>{v}</div>
        </div>)}
      </div>
      <div style={{ display: "flex", justifyContent: "center", marginTop: 22, fontSize: 23, color: MUTED }}>Bukan ajakan membeli atau menjual. Keputusan dan risiko ada di tanganmu.</div>
    </div>,
    { width: 1080, height: 1080, headers: { "Cache-Control": "private, no-store" } },
  );
}
