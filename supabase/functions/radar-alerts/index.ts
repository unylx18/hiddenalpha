// Supabase Edge Function `radar-alerts` (verify_jwt = false; pg_cron every 10 minutes with
// x-cron-secret). Sends Telegram alerts from Radar data to subscribers with Telegram linked:
//   - a favourite moves at least `move_pct` percent over 24h (once per day per direction);
//   - a favourite reaches extreme funding (|rate| >= 0.05% per 8h; once per day per sign);
//   - market alert: BTC moves 5% or more over 24h (once per day per direction).
// One Bybit tickers call serves every user. Each alert key is claimed in the database
// before sending, so overlapping runs never send twice.

declare const Deno: { env: { get(name: string): string | undefined }; serve(h: (req: Request) => Response | Promise<Response>): void };

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
const APP_URL = Deno.env.get("HIDDENALPHA_APP_URL") ?? "https://hiddenalpha.vercel.app";
const BYBIT = "https://api.bybit.id";
const EXTREME_FUNDING_8H = 0.0005;
const MARKET_MOVE = 5;

type Ticker = { symbol: string; price: number; change: number; funding8h: number | null };
type Target = { user_id: string; chat_id: number; move_pct: number | null; funding_on: boolean; market_on: boolean; symbols: string[] };

async function rest(path: string, init: RequestInit = {}) {
  const headers: Record<string, string> = { apikey: SERVICE_KEY, "Content-Type": "application/json" };
  if (!SERVICE_KEY.startsWith("sb_")) headers.Authorization = `Bearer ${SERVICE_KEY}`;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers });
  if (!res.ok) throw new Error(`PostgREST ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}
const rpc = async (fn: string, args: Record<string, unknown>) => (await rest(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) })).json();

async function bybit(path: string) {
  const res = await fetch(`${BYBIT}${path}`, { signal: AbortSignal.timeout(10_000) });
  const j = await res.json() as { retCode: number; retMsg: string; result: { list?: Record<string, unknown>[]; nextPageCursor?: string } };
  if (j.retCode !== 0) throw new Error(j.retMsg);
  return j.result;
}

async function tickers(): Promise<Map<string, Ticker>> {
  const interval = new Map<string, number>();
  let cursor = "";
  for (let page = 0; page < 5; page++) {
    const r = await bybit(`/v5/market/instruments-info?category=linear&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    for (const x of r.list ?? []) if (x.status === "Trading" && x.quoteCoin === "USDT") interval.set(String(x.symbol), Number(x.fundingInterval) || 480);
    cursor = r.nextPageCursor ?? "";
    if (!cursor) break;
  }
  const out = new Map<string, Ticker>();
  for (const t of (await bybit("/v5/market/tickers?category=linear")).list ?? []) {
    const symbol = String(t.symbol);
    if (!interval.has(symbol)) continue;
    const price = Number(t.lastPrice), change = Number(t.price24hPcnt) * 100, f = Number(t.fundingRate);
    if (!(price > 0) || !Number.isFinite(change)) continue;
    out.set(symbol, { symbol, price, change, funding8h: Number.isFinite(f) ? f * (8 / ((interval.get(symbol) ?? 480) / 60)) : null });
  }
  return out;
}

const pct = (v: number, d = 1) => `${v > 0 ? "+" : ""}${v.toFixed(d).replace(".", ",")}%`;
const px = (v: number) => {
  const a = Math.abs(v), d = a >= 1000 ? 2 : a >= 1 ? 4 : a >= 0.01 ? 5 : 8;
  return v.toLocaleString("en-US", { maximumFractionDigits: d });
};
const base = (s: string) => s.replace(/USDT$/, "");

async function send(chatId: number, text: string) {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true }),
  });
  if (res.status === 403) await rpc("ha_telegram_unlink_chat", { p_chat_id: chatId }).catch(() => null);
  return res.ok;
}

async function run() {
  const [market, targets] = await Promise.all([tickers(), rpc("ha_alert_targets", {}) as Promise<Target[]>]);
  const day = new Date().toISOString().slice(0, 10);
  const btc = market.get("BTCUSDT");
  let sent = 0, alerts = 0;
  for (const t of targets) {
    const lines: string[] = [];
    const claim = async (key: string) => (await rpc("ha_claim_alert", { p_user: t.user_id, p_key: `${key}:${day}` })) === true;
    for (const sym of t.symbols ?? []) {
      const q = market.get(sym);
      if (!q) continue;
      if (t.move_pct !== null && Math.abs(q.change) >= Number(t.move_pct)) {
        const dir = q.change > 0 ? "up" : "down";
        if (await claim(`move:${sym}:${dir}`)) lines.push(`${q.change > 0 ? "🟢" : "🔴"} <b>${base(sym)}</b> ${q.change > 0 ? "naik" : "turun"} <b>${pct(q.change)}</b> dalam 24 jam · ${px(q.price)}`);
      }
      if (t.funding_on && q.funding8h !== null && Math.abs(q.funding8h) >= EXTREME_FUNDING_8H) {
        const sign = q.funding8h > 0 ? "pos" : "neg";
        if (await claim(`funding:${sym}:${sign}`)) lines.push(`⚠️ Funding ekstrem <b>${base(sym)}</b>: ${pct(q.funding8h * 100, 3)} per 8 jam (${q.funding8h > 0 ? "long ramai, long membayar short" : "short ramai, short membayar long"})`);
      }
    }
    if (t.market_on && btc && Math.abs(btc.change) >= MARKET_MOVE) {
      if (await claim(`market:btc:${btc.change > 0 ? "up" : "down"}`)) lines.push(`🌐 Pasar: BTC ${btc.change > 0 ? "naik" : "turun"} <b>${pct(btc.change)}</b> dalam 24 jam · ${px(btc.price)}`);
    }
    if (!lines.length) continue;
    alerts += lines.length;
    const text = ["📡 <b>Radar Hidden Alpha</b>", "", ...lines, "", `${APP_URL}/radar`, "<i>Data pasar, bukan sinyal beli atau jual. Atur alert di Radar.</i>"].join("\n");
    if (await send(t.chat_id, text)) sent++;
    await new Promise(r => setTimeout(r, 40));
  }
  return { users: targets.length, alerts, messages: sent, pairs: market.size };
}

Deno.serve(async (req) => {
  const secret = req.headers.get("x-cron-secret") ?? "";
  if (secret.length < 32) return Response.json({ ok: false }, { status: 401 });
  const ok = await rpc("ha_verify_cron_secret", { p_secret: secret }).catch(() => false);
  if (ok !== true) return Response.json({ ok: false }, { status: 401 });
  if (!BOT_TOKEN) return Response.json({ ok: true, skipped: "TELEGRAM_BOT_TOKEN is not set" });
  try { return Response.json({ ok: true, ...(await run()) }); }
  catch (e) { return Response.json({ ok: false, error: String(e).slice(0, 300) }, { status: 500 }); }
});
