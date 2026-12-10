// Source for the Supabase Edge Function `research-runner` (verify_jwt = false, x-cron-secret).
// Small research jobs that need Bybit history. Bundled by scripts/build-research-edge.sh.
//   {mode:"trend-research", symbol}   Trend Harian exit variants -> ha_research_trades
import { TREND_FROM, TREND_RUN, runTrendExitResearch } from "../../../lib/trading/sim/research-trend-exit.ts";

declare const Deno: { env: { get(name: string): string | undefined }; serve(h: (req: Request) => Response | Promise<Response>): void };

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const HOSTS = ["https://api.bybit.id", "https://api.bybit.com", "https://api.bytick.com"];
const MIN = 60_000, H = 60 * MIN, DAY = 24 * H;

async function rest(path: string, init: RequestInit = {}) {
  const headers: Record<string, string> = { apikey: SERVICE_KEY, "Content-Type": "application/json", Prefer: "return=minimal" };
  if (!SERVICE_KEY.startsWith("sb_")) headers.Authorization = `Bearer ${SERVICE_KEY}`;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> ?? {}) } });
  if (!res.ok) throw new Error(`PostgREST ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}

let host = 0;
async function bybit(path: string): Promise<string[][]> {
  let last: unknown;
  for (let a = 0; a < HOSTS.length * 2; a++) {
    const h = HOSTS[(host + a) % HOSTS.length];
    try {
      const r = await fetch(h + path, { signal: AbortSignal.timeout(15_000) });
      const j = await r.json() as { retCode: number; retMsg: string; result: { list?: string[][] } };
      if (j.retCode !== 0) throw new Error(j.retMsg);
      host = (host + a) % HOSTS.length;
      return j.result.list ?? [];
    } catch (e) { last = e; await new Promise(r => setTimeout(r, 300 * (a + 1))); }
  }
  throw last;
}
const ivMs = (iv: string) => iv === "D" ? DAY : Number(iv) * MIN;
/** Closed candles in [start, end), oldest first. */
async function range(symbol: string, iv: string, start: number, end: number): Promise<K[]> {
  const ms = ivMs(iv), now = Date.now();
  const windows: number[] = [];
  for (let s = start; s < end; s += 1000 * ms) windows.push(s);
  const out = new Map<number, K>();
  for (let i = 0; i < windows.length; i += 5) {
    const pages = await Promise.all(windows.slice(i, i + 5).map(s =>
      bybit(`/v5/market/kline?category=linear&symbol=${symbol}&interval=${iv}&limit=1000&start=${s}&end=${Math.min(end - 1, s + 999 * ms)}`)));
    for (const rows of pages) for (const r of rows) {
      const k = { t: +r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] };
      if (k.t >= start && k.t < end && k.t + ms <= now) out.set(k.t, k);
    }
  }
  return [...out.values()].sort((a, b) => a.t - b.t);
}

async function insertRows(table: string, rows: Record<string, unknown>[], prefer = "return=minimal") {
  for (let i = 0; i < rows.length; i += 400) await rest(table, { method: "POST", body: JSON.stringify(rows.slice(i, i + 400)), headers: { Prefer: prefer } });
}

async function trendResearch(symbol: string) {
  const now = Date.now();
  const [d, h1] = await Promise.all([range(symbol, "D", TREND_FROM - 60 * DAY, now), range(symbol, "60", TREND_FROM, now)]);
  const trades = runTrendExitResearch(symbol, d, h1);
  await rest(`ha_research_trades?run=eq.${TREND_RUN}&symbol=eq.${symbol}`, { method: "DELETE" });
  await insertRows("ha_research_trades", trades.map(t => ({ run: TREND_RUN, ...t })));
  return { symbol, trades: trades.length, days: d.length, hours: h1.length };
}

Deno.serve(async (req) => {
  const secret = req.headers.get("x-cron-secret") ?? "";
  if (secret.length < 32) return Response.json({ ok: false }, { status: 401 });
  const ok = await (await rest("rpc/ha_verify_cron_secret", { method: "POST", body: JSON.stringify({ p_secret: secret }), headers: { Prefer: "" } })).json().catch(() => false);
  if (ok !== true) return Response.json({ ok: false }, { status: 401 });
  const b = await req.json().catch(() => ({})) as { mode?: string; symbol?: string };
  try {
    if (b.mode !== "trend-research") throw new Error("unknown mode");
    return Response.json({ ok: true, ...(await trendResearch(String(b.symbol))) });
  } catch (e) { console.error(String(e)); return Response.json({ ok: false, error: String(e).slice(0, 300) }, { status: 500 }); }
});
