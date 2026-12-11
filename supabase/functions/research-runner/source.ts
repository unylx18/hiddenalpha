// Source for the Supabase Edge Function `research-runner` (verify_jwt = false, x-cron-secret).
// Small research jobs that need Bybit history. Bundled by scripts/build-research-edge.sh.
//   {mode:"trend-research", symbol}   Trend Harian exit variants -> ha_research_trades
//   {mode:"trend-sim", symbol, from, to}  re-run the Trend Harian replay for one symbol -> ha_sim_candidates
//   {mode:"trend-select"}             book rules for Trend Harian -> ha_sim_signals
//   {mode:"universe"}                 top 150 Bybit USDT perps (listed < Nov 2024) -> ha_research_agg (signal "universe")
//   {mode:"swingx", symbol}           Swing 4J candidates 2025 -> Dec 2026 -> ha_sim_candidates (engine "swingx")
//   {mode:"swingx-stats"}             caps 5/10/15/20 x universe -> ha_research_agg (signal "swingx")
//   {mode:"scalp30-sim", symbol, from, to}  Scalp 30m preview candidates -> ha_sim_candidates
//   {mode:"select", engine}           book rules for one engine's candidates -> ha_sim_signals
//   {mode:"grid", symbol}             Gold Grid rule on a crypto pair (15m and 5m) -> ha_research_trades
//   {mode:"scalp", symbol, tf}        scalping search, 8 signals x 3 tf x 30 exits -> ha_research_agg
//   {mode:"intra2", symbol, tf}       intraday round 2 (5m also writes 10m) -> ha_research_trades
import { SCALP_RUN, runScalp } from "../../../lib/trading/sim/research-scalp.ts";
import { GRID_RUN, runCryptoGrid } from "../../../lib/trading/sim/research-grid.ts";
import { SCALP30, SWING, SWING_UNIVERSE, TREND, selectCandidates, swingCandidates, trendCandidates, type SimRow } from "../../../lib/trading/sim/crypto.ts";
import { scalp30Candidates } from "../../../lib/trading/sim/scalp30.ts";
import { SWINGX_FROM, SWINGX_RUN, SWINGX_TO, universeStats } from "../../../lib/trading/sim/research-universe.ts";
import { RESEARCH2_RUN, runIntradayResearch2 } from "../../../lib/trading/sim/research-intraday2.ts";
import { RESEARCH_FROM, RESEARCH_TO, aggregate } from "../../../lib/trading/sim/research-intraday.ts";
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

async function intra2(symbol: string, tf: string) {
  const now = Date.now();
  const iv: Record<string, [string, number]> = { "5m": ["5", 5 * MIN], "15m": ["15", 15 * MIN], "30m": ["30", 30 * MIN], "1h": ["60", H] };
  if (!iv[tf]) throw new Error("unknown tf");
  const [code, ms] = iv[tf];
  const htfMs = tf === "1h" ? 4 * H : H;
  const [bars, htf] = await Promise.all([
    range(symbol, code, RESEARCH_FROM - 400 * ms, Math.min(now, RESEARCH_TO + 3 * DAY)),
    range(symbol, htfMs === H ? "60" : "240", RESEARCH_FROM - 80 * htfMs, Math.min(now, RESEARCH_TO + 3 * DAY)),
  ]);
  const trades = runIntradayResearch2(symbol, tf, ms, bars, htf, htfMs);
  if (tf === "5m") trades.push(...runIntradayResearch2(symbol, "10m", 10 * MIN, aggregate(bars, 10 * MIN), htf, htfMs));
  const tfs = tf === "5m" ? "(5m,10m)" : `(${tf})`;
  await rest(`ha_research_trades?run=eq.${RESEARCH2_RUN}&symbol=eq.${symbol}&tf=in.${tfs}`, { method: "DELETE" });
  await insertRows("ha_research_trades", trades.map(t => ({ run: RESEARCH2_RUN, ...t })));
  return { symbol, tf, trades: trades.length, bars: bars.length };
}

async function trendSim(symbol: string, from: number, to: number) {
  const now = Date.now();
  const [d, h1] = await Promise.all([range(symbol, "D", from - 270 * DAY, now), range(symbol, "60", from, now)]);
  const rows = trendCandidates(symbol, d, h1, from, to);
  await rest(`ha_sim_candidates?engine=eq.${TREND}&symbol=eq.${symbol}`, { method: "DELETE" });
  await insertRows("ha_sim_candidates", rows.map(r => ({ engine: TREND, symbol, signal_at: r.signal_at, row: r })));
  return { symbol, candidates: rows.length };
}
async function candidatesOf(engine: string) {
  const all: SimRow[] = [];
  for (let off = 0; ; off += 1000) {
    const page = await (await rest(`ha_sim_candidates?select=row&engine=eq.${engine}&order=id&limit=1000&offset=${off}`, { headers: { Prefer: "" } })).json() as { row: SimRow }[];
    all.push(...page.map(p => p.row));
    if (page.length < 1000) break;
  }
  return all;
}
async function selectEngine(engine: string) {
  const all = await candidatesOf(engine);
  const chosen = selectCandidates(engine, all);
  await rest(`ha_sim_signals?engine=eq.${engine}`, { method: "DELETE" });
  await insertRows("ha_sim_signals", chosen.map(r => ({ ...r })));
  return { candidates: all.length, published: chosen.length };
}
const trendSelect = () => selectEngine(TREND);

const STABLE = new Set(["USDC", "USDE", "FDUSD", "TUSD", "DAI", "USDD", "PYUSD", "USD1", "BUSD", "XAUT", "PAXG", "XAU", "XAG"]);
async function getJson<T>(path: string): Promise<T> {
  let last: unknown;
  for (const h of HOSTS) {
    try { const j = await (await fetch(h + path, { signal: AbortSignal.timeout(15_000) })).json() as { retCode: number; retMsg: string }; if (j.retCode !== 0) throw new Error(j.retMsg); return j as T; }
    catch (e) { last = e; }
  }
  throw last;
}
async function universe() {
  type Inst = { symbol: string; baseCoin: string; quoteCoin: string; status: string; contractType: string; launchTime: string };
  const insts: Inst[] = [];
  let cursor = "";
  for (let i = 0; i < 10; i++) {
    const j = await getJson<{ result: { list: Inst[]; nextPageCursor?: string } }>(`/v5/market/instruments-info?category=linear&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    insts.push(...j.result.list);
    cursor = j.result.nextPageCursor ?? "";
    if (!cursor) break;
  }
  const ok = new Set(insts.filter(x => x.quoteCoin === "USDT" && x.status === "Trading" && x.contractType === "LinearPerpetual"
    && +x.launchTime < Date.UTC(2024, 10, 1) && !STABLE.has(x.baseCoin) && /^[A-Z0-9]{2,20}USDT$/.test(x.symbol)).map(x => x.symbol));
  const t = await getJson<{ result: { list: { symbol: string; turnover24h: string }[] } }>("/v5/market/tickers?category=linear");
  const top = t.result.list.filter(x => ok.has(x.symbol)).sort((a, b) => +b.turnover24h - +a.turnover24h).slice(0, 150);
  await rest(`ha_research_agg?run=eq.${SWINGX_RUN}&signal=eq.universe`, { method: "DELETE" });
  await insertRows("ha_research_agg", top.map((x, i) => ({ run: SWINGX_RUN, symbol: x.symbol, signal: "universe", tf: "-", exit: "-", split: "-",
    n: i + 1, sum_net: +x.turnover24h, sumsq_net: 0, sum_gross: 0, wins: 0, hold_bars: 0 })));
  return { eligible: ok.size, picked: top.length, last: top.at(-1)?.symbol, lastTurnover: top.at(-1)?.turnover24h };
}
async function swingx(symbol: string) {
  const now = Date.now(), H4 = 4 * H;
  const [b4, h1] = await Promise.all([range(symbol, "240", SWINGX_FROM - 320 * H4, now), range(symbol, "60", SWINGX_FROM, now)]);
  const rows = swingCandidates(symbol, b4, h1, SWINGX_FROM, SWINGX_TO);
  await rest(`ha_sim_candidates?engine=eq.swingx&symbol=eq.${symbol}`, { method: "DELETE" });
  await insertRows("ha_sim_candidates", rows.map(r => ({ engine: "swingx", symbol, signal_at: r.signal_at, row: r })));
  return { symbol, candidates: rows.length, bars4h: b4.length };
}
async function swingxStats() {
  const uni = await (await rest(`ha_research_agg?select=symbol&run=eq.${SWINGX_RUN}&signal=eq.universe&order=n`, { headers: { Prefer: "" } })).json() as { symbol: string }[];
  const order = uni.map(u => u.symbol);
  const all = (await candidatesOf("swingx")).filter(r => r.engine === SWING);
  const st = universeStats(all, order, SWING_UNIVERSE);
  await rest(`ha_research_agg?run=eq.${SWINGX_RUN}&signal=eq.swingx`, { method: "DELETE" });
  await insertRows("ha_research_agg", st.map(x => ({ run: SWINGX_RUN, symbol: "ALL", signal: "swingx", tf: `cap${x.cap}`, exit: x.set, split: x.split,
    n: x.n, sum_net: x.net, sumsq_net: x.sq, sum_gross: x.gross, wins: x.wins, hold_bars: x.maxdd })));
  return { candidates: all.length, symbols: new Set(all.map(r => r.symbol)).size, rows: st.length };
}
async function scalp30Sim(symbol: string, from: number, to: number) {
  const end = Math.min(Date.now(), to + 2 * DAY);
  const m5 = await range(symbol, "5", from - 14 * DAY, end);
  const rows = scalp30Candidates(symbol, aggregate(m5, 30 * MIN), aggregate(m5, 4 * H), m5, from, to);
  await rest(`ha_sim_candidates?engine=eq.${SCALP30}&symbol=eq.${symbol}`, { method: "DELETE" });
  await insertRows("ha_sim_candidates", rows.map(r => ({ engine: SCALP30, symbol, signal_at: r.signal_at, row: r })));
  return { symbol, candidates: rows.length };
}

async function grid(symbol: string) {
  const now = Date.now(), end = Math.min(now, RESEARCH_TO + 2 * DAY);
  const [m5, m15, h1, h4] = await Promise.all([
    range(symbol, "5", RESEARCH_FROM - 230 * 5 * MIN, end), range(symbol, "15", RESEARCH_FROM - 230 * 15 * MIN, end),
    range(symbol, "60", RESEARCH_FROM - 230 * H, end), range(symbol, "240", RESEARCH_FROM - 230 * 4 * H, end),
  ]);
  const trades = [...runCryptoGrid("grid15", symbol, m15, 15 * MIN, h4, 4 * H, m5), ...runCryptoGrid("grid5", symbol, m5, 5 * MIN, h1, H, m5)];
  await rest(`ha_research_trades?run=eq.${GRID_RUN}&symbol=eq.${symbol}`, { method: "DELETE" });
  await insertRows("ha_research_trades", trades.map(t => ({ run: GRID_RUN, ...t })));
  return { symbol, trades: trades.length, bars5: m5.length };
}

async function scalp(symbol: string, tf: string) {
  const conf: Record<string, [number, number]> = { "5m": [5 * MIN, H], "15m": [15 * MIN, 4 * H], "30m": [30 * MIN, 4 * H] };
  if (!conf[tf]) throw new Error("unknown tf");
  const [ms, hm] = conf[tf];
  const end = Math.min(Date.now(), RESEARCH_TO + 2 * DAY);
  const m5 = await range(symbol, "5", RESEARCH_FROM - 14 * DAY, end);
  const rows = runScalp(tf, tf === "5m" ? m5 : aggregate(m5, ms), ms, aggregate(m5, hm), hm, m5);
  await rest(`ha_research_agg?run=eq.${SCALP_RUN}&symbol=eq.${symbol}&tf=eq.${tf}`, { method: "DELETE" });
  await insertRows("ha_research_agg", rows.map(r => ({ run: SCALP_RUN, symbol, ...r })));
  return { symbol, tf, rows: rows.length, bars5: m5.length };
}

Deno.serve(async (req) => {
  const secret = req.headers.get("x-cron-secret") ?? "";
  if (secret.length < 32) return Response.json({ ok: false }, { status: 401 });
  const ok = await (await rest("rpc/ha_verify_cron_secret", { method: "POST", body: JSON.stringify({ p_secret: secret }), headers: { Prefer: "" } })).json().catch(() => false);
  if (ok !== true) return Response.json({ ok: false }, { status: 401 });
  const b = await req.json().catch(() => ({})) as { mode?: string; symbol?: string; tf?: string; from?: string; to?: string };
  try {
    if (b.mode === "trend-research") return Response.json({ ok: true, ...(await trendResearch(String(b.symbol))) });
    if (b.mode === "trend-sim") return Response.json({ ok: true, ...(await trendSim(String(b.symbol), Date.parse(String(b.from)), Date.parse(String(b.to)))) });
    if (b.mode === "trend-select") return Response.json({ ok: true, ...(await trendSelect()) });
    if (b.mode === "universe") return Response.json({ ok: true, ...(await universe()) });
    if (b.mode === "swingx") return Response.json({ ok: true, ...(await swingx(String(b.symbol))) });
    if (b.mode === "swingx-stats") return Response.json({ ok: true, ...(await swingxStats()) });
    if (b.mode === "scalp30-sim") return Response.json({ ok: true, ...(await scalp30Sim(String(b.symbol), Date.parse(String(b.from)), Date.parse(String(b.to)))) });
    if (b.mode === "select") return Response.json({ ok: true, ...(await selectEngine(String(b.engine))) });
    if (b.mode === "scalp") return Response.json({ ok: true, ...(await scalp(String(b.symbol), String(b.tf))) });
    if (b.mode === "grid") return Response.json({ ok: true, ...(await grid(String(b.symbol))) });
    if (b.mode === "intra2") return Response.json({ ok: true, ...(await intra2(String(b.symbol), String(b.tf))) });
    throw new Error("unknown mode");
  } catch (e) { console.error(String(e)); return Response.json({ ok: false, error: String(e).slice(0, 300) }, { status: 500 }); }
});
