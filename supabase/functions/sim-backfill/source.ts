// Source for the Supabase Edge Function `sim-backfill` (verify_jwt = false, x-cron-secret).
// Replays the live engines on historical Bybit candles and stores the result in
// public.ha_sim_signals, a table that is never mixed with live signals (no push,
// no Telegram, not in the live track record). Bundled by scripts/build-sim-edge.sh.
//
//   {mode:"crypto", engine, symbol, from, to}  one symbol of one crypto engine -> ha_sim_candidates
//   {mode:"select", engine}                    book rules over all candidates -> ha_sim_signals
//   {mode:"gold", engine, from, to}            one gold engine -> ha_sim_signals
//   {mode:"trend-research", symbol}            Trend Harian exit variants -> ha_research_trades
//   {mode:"research", symbol, tf}              intraday research (5m also writes 10m) -> ha_research_trades
import {
  INTRA, SWING, TREND, intradayCandidates, selectCandidates, swingCandidates, trendCandidates, type K, type SimRow,
} from "../../../lib/trading/sim/crypto.ts";
import { GOLD_PUB, goldSim, type GoldEngine } from "../../../lib/trading/sim/gold.ts";
import { TREND_FROM, TREND_RUN, runTrendExitResearch } from "../../../lib/trading/sim/research-trend-exit.ts";
import { RESEARCH_FROM, RESEARCH_RUN, RESEARCH_TO, aggregate, runIntradayResearch } from "../../../lib/trading/sim/research-intraday.ts";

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
const simRow = (r: SimRow) => ({ ...r });

async function crypto(engine: string, symbol: string, from: number, to: number) {
  const now = Date.now();
  let rows: SimRow[];
  if (engine === INTRA) {
    const M15 = 15 * MIN;
    const bars = await range(symbol, "15", from - 1010 * M15, Math.min(now, to + 60 * M15));
    rows = intradayCandidates(symbol, bars, from, to);
  } else if (engine === SWING) {
    const [b4, h1] = await Promise.all([range(symbol, "240", from - 330 * 4 * H, now), range(symbol, "60", from, now)]);
    rows = swingCandidates(symbol, b4, h1, from, to);
  } else if (engine === TREND) {
    const [d, h1] = await Promise.all([range(symbol, "D", from - 270 * DAY, now), range(symbol, "60", from, now)]);
    rows = trendCandidates(symbol, d, h1, from, to);
  } else throw new Error("unknown engine");
  await rest(`ha_sim_candidates?engine=eq.${engine}&symbol=eq.${symbol}&signal_at=gte.${new Date(from).toISOString()}&signal_at=lt.${new Date(to).toISOString()}`, { method: "DELETE" });
  await insertRows("ha_sim_candidates", rows.map(r => ({ engine, symbol, signal_at: r.signal_at, row: r })));
  return { engine, symbol, candidates: rows.length, filled: rows.filter(r => r.filled_at).length };
}

async function select(engine: string) {
  const all: SimRow[] = [];
  for (let off = 0; ; off += 1000) {
    const page = await (await rest(`ha_sim_candidates?select=row&engine=eq.${engine}&order=id&limit=1000&offset=${off}`, { headers: { Prefer: "" } })).json() as { row: SimRow }[];
    all.push(...page.map(p => p.row));
    if (page.length < 1000) break;
  }
  const chosen = selectCandidates(engine, all);
  await rest(`ha_sim_signals?engine=eq.${engine}`, { method: "DELETE" });
  await insertRows("ha_sim_signals", chosen.map(simRow));
  return { engine, candidates: all.length, published: chosen.length };
}

async function gold(engine: GoldEngine, from: number, to: number) {
  const now = Date.now(), S = "XAUUSDT";
  const [k5, k15, k60, k240, kD] = await Promise.all([
    range(S, "5", from - DAY, now), range(S, "15", from - 20 * DAY, now), range(S, "60", from - 20 * DAY, now),
    range(S, "240", from - 60 * DAY, now), range(S, "D", from - 70 * DAY, now),
  ]);
  const rows = goldSim(engine, { k5, k15, k60, k240, kD }, from, to);
  await rest(`ha_sim_signals?engine=eq.${GOLD_PUB[engine].id}`, { method: "DELETE" });
  await insertRows("ha_sim_signals", rows.map(simRow));
  return { engine: GOLD_PUB[engine].id, published: rows.length, bars5: k5.length, first5: k5[0] ? new Date(k5[0].t).toISOString() : null };
}

async function research(symbol: string, tf: string) {
  const now = Date.now(), M = MIN;
  const iv: Record<string, [string, number]> = { "5m": ["5", 5 * M], "15m": ["15", 15 * M], "30m": ["30", 30 * M], "1h": ["60", H] };
  if (!iv[tf]) throw new Error("unknown tf");
  const [code, ms] = iv[tf];
  const htfMs = tf === "1h" ? 4 * H : H;
  const [bars, htf] = await Promise.all([
    range(symbol, code, RESEARCH_FROM - 200 * ms, Math.min(now, RESEARCH_TO + 3 * DAY)),
    range(symbol, htfMs === H ? "60" : "240", RESEARCH_FROM - 80 * htfMs, Math.min(now, RESEARCH_TO + 3 * DAY)),
  ]);
  const trades = runIntradayResearch(symbol, tf, ms, bars, htf, htfMs);
  if (tf === "5m") trades.push(...runIntradayResearch(symbol, "10m", 10 * M, aggregate(bars, 10 * M), htf, htfMs));
  const tfs = tf === "5m" ? "(5m,10m)" : `(${tf})`;
  await rest(`ha_research_trades?run=eq.${RESEARCH_RUN}&symbol=eq.${symbol}&tf=in.${tfs}`, { method: "DELETE" });
  await insertRows("ha_research_trades", trades.map(t => ({ run: RESEARCH_RUN, ...t })));
  return { symbol, tf, trades: trades.length, bars: bars.length };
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
  const b = await req.json().catch(() => ({})) as { mode?: string; engine?: string; symbol?: string; from?: string; to?: string };
  try {
    const from = Date.parse(b.from ?? ""), to = Date.parse(b.to ?? "");
    const out = b.mode === "crypto" ? await crypto(String(b.engine), String(b.symbol), from, to)
      : b.mode === "select" ? await select(String(b.engine))
      : b.mode === "gold" ? await gold(b.engine as GoldEngine, from, to)
      : b.mode === "trend-research" ? await trendResearch(String(b.symbol))
      : b.mode === "research" ? await research(String(b.symbol), String((b as { tf?: string }).tf))
      : (() => { throw new Error("unknown mode"); })();
    return Response.json({ ok: true, ...out });
  } catch (e) { console.error(String(e)); return Response.json({ ok: false, error: String(e).slice(0, 300) }, { status: 500 }); }
});
