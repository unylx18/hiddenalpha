// Source for the Supabase Edge Function `research-runner` (verify_jwt = false, x-cron-secret).
// Small research jobs that need Bybit history. Bundled by scripts/build-research-edge.sh.
//   {mode:"trend-sim", symbol, from, to}  re-run the Trend Harian replay for one symbol -> ha_sim_candidates
//   {mode:"trend-select"}             book rules for Trend Harian -> ha_sim_signals
//   {mode:"universe"}                 top 150 Bybit USDT perps (listed < Nov 2024) -> ha_research_agg (signal "universe")
//   {mode:"swingx", symbol}           Swing 4J candidates 2025 -> Dec 2026 -> ha_sim_candidates (engine "swingx")
//   {mode:"swingx-stats", top}        caps 5/10/15/20 x top-N universe -> ha_research_agg (signal "swingx")
//   {mode:"scalp30-sim", symbol, from, to}  Scalp 30m preview candidates -> ha_sim_candidates
//   {mode:"swing-resim", from, to}    Swing 4J replay on the live universe/cap from swingx candidates -> ha_sim_signals
//   {mode:"select", engine}           book rules for one engine's candidates -> ha_sim_signals
//   {mode:"mover", symbol}            top-mover 1:1 candidates (run mover-2026-12-11) -> ha_research_mover
import { SCALP30, SWING, SWING_UNIVERSE, TREND, selectCandidates, swingCandidates, trendCandidates, type SimRow } from "../../../lib/trading/sim/crypto.ts";
import { CORE_29, SWING_UNIVERSE_90 } from "../../../lib/trading/v2/universe.ts";
import { scalp30Candidates } from "../../../lib/trading/sim/scalp30.ts";
import { MOVER_FROM, MOVER_TO, moverCandidates } from "../../../lib/trading/sim/research-mover.ts";
import { IDEAS_FROM, IDEAS_TO, IDEAS_VARIANTS, ideaCandidates, type Funding } from "../../../lib/trading/sim/research-ideas.ts";
import { SWINGX_FROM, SWINGX_RUN, SWINGX_TO, extraStats, universeStats } from "../../../lib/trading/sim/research-universe.ts";
import { RESEARCH_FROM, RESEARCH_TO, aggregate } from "../../../lib/trading/sim/research-intraday.ts";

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
async function swingxStats(top: number) {
  const uni = await (await rest(`ha_research_agg?select=symbol&run=eq.${SWINGX_RUN}&signal=eq.universe&order=n`, { headers: { Prefer: "" } })).json() as { symbol: string }[];
  const order = uni.map(u => u.symbol).slice(0, top);
  const inUni = new Set(order);
  const all = (await candidatesOf("swingx")).filter(r => r.engine === SWING && inUni.has(r.symbol));
  const st = universeStats(all, order, CORE_29);
  await rest(`ha_research_agg?run=eq.${SWINGX_RUN}&signal=eq.swingx&symbol=eq.top${top}`, { method: "DELETE" });
  await insertRows("ha_research_agg", st.map(x => ({ run: SWINGX_RUN, symbol: `top${top}`, signal: "swingx", tf: `cap${x.cap}`, exit: x.set, split: x.split,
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



/** Swing 4J 6-month replay from the stored swingx candidates. core=true uses the original 29; cap overrides per-side cap. */
async function swingResim(from: number, to: number, core: boolean, cap?: number) {
  const uni = new Set<string>(core ? CORE_29 : SWING_UNIVERSE);
  const order = core ? [...CORE_29] : [...SWING_UNIVERSE];
  const all = (await candidatesOf("swingx")).filter(r => r.engine === SWING && uni.has(r.symbol) && Date.parse(r.signal_at) >= from && Date.parse(r.signal_at) < to);
  const chosen = selectCandidates(SWING, all, { order, ...(cap ? { maxPerSide: cap } : {}) });
  await rest(`ha_sim_signals?engine=eq.${SWING}`, { method: "DELETE" });
  await insertRows("ha_sim_signals", chosen.map(r => ({ ...r })));
  return { candidates: all.length, symbols: uni.size, published: chosen.length };
}
/** Same window, several universes and caps; stats only -> ha_research_agg (signal "swingcmp"). */
async function swingCompare(from: number, to: number, sizes: number[]) {
  const all = (await candidatesOf("swingx")).filter(r => r.engine === SWING && Date.parse(r.signal_at) >= from && Date.parse(r.signal_at) < to);
  const rows: Record<string, unknown>[] = [];
  for (const [name, list] of sizes.map(n => [`u${n}`, SWING_UNIVERSE_90.slice(0, n)] as const)) {
    const uni = new Set<string>(list);
    const mine = all.filter(r => uni.has(r.symbol));
    for (const cap of [5, 10, 20]) {
      const chosen = selectCandidates(SWING, mine, { order: list, maxPerSide: cap })
        .filter(r => r.result_r != null && r.closed_at).sort((a, b) => Date.parse(a.closed_at!) - Date.parse(b.closed_at!));
      let eq = 0, peak = 0, dd = 0, sum = 0, sq = 0, wins = 0;
      for (const r of chosen) { const x = r.result_r!; sum += x; sq += x * x; if (x > 0) wins++; eq += x; peak = Math.max(peak, eq); dd = Math.max(dd, peak - eq); }
      rows.push({ run: SWINGX_RUN, symbol: name, signal: "swingcmp", tf: `cap${cap}`, exit: "6m", split: "hold", n: chosen.length, sum_net: sum, sumsq_net: sq, sum_gross: sum, wins, hold_bars: dd });
    }
  }
  await rest(`ha_research_agg?run=eq.${SWINGX_RUN}&signal=eq.swingcmp&symbol=in.(${sizes.map(n => `u${n}`).join(",")})`, { method: "DELETE" });
  await insertRows("ha_research_agg", rows);
  return { rows: rows.length };
}

/** Top-mover candidates for one pair (see lib/trading/sim/research-mover.ts). */
async function mover(symbol: string) {
  const m5 = await range(symbol, "5", MOVER_FROM - DAY - 10 * MIN, Math.min(Date.now(), MOVER_TO + 5 * H));
  const rows = moverCandidates(m5, MOVER_FROM, MOVER_TO);
  await rest(`ha_research_mover?symbol=eq.${symbol}&variant=in.(A3,A5,B,C3)`, { method: "DELETE" });
  for (let i = 0; i < rows.length; i += 2000) await rest("ha_research_mover", { method: "POST", body: JSON.stringify(rows.slice(i, i + 2000).map(r => ({ ...r, symbol }))) });
  return { symbol, bars: m5.length, candidates: rows.length };
}

/** Round 3: extra pairs as their own small book -> ha_research_agg (signal "swingextra"). */
async function swingExtra() {
  const all = (await candidatesOf("swingx")).filter(r => r.engine === SWING);
  const st = extraStats(all, SWING_UNIVERSE_90);
  await rest(`ha_research_agg?run=eq.${SWINGX_RUN}&signal=eq.swingextra`, { method: "DELETE" });
  await insertRows("ha_research_agg", st.map(x => ({ run: SWINGX_RUN, symbol: `p${x.pool}-${x.filter}`, signal: "swingextra", tf: `cap${x.cap}`, exit: "extra", split: x.split,
    n: x.n, sum_net: x.net, sumsq_net: x.sq, sum_gross: x.gross, wins: x.wins, hold_bars: x.maxdd })));
  return { candidates: all.length, rows: st.length };
}

/** Settled funding rates in [start, end), oldest first (Bybit pages 200 at a time, newest first). */
async function fundingHistory(symbol: string, start: number, end: number): Promise<Funding[]> {
  const out = new Map<number, number>();
  let cursorEnd = end;
  for (let page = 0; page < 40; page++) {
    const list = await bybit(`/v5/market/funding/history?category=linear&symbol=${symbol}&startTime=${start}&endTime=${cursorEnd}&limit=200`) as unknown as { fundingRate: string; fundingRateTimestamp: string }[];
    if (!list.length) break;
    for (const f of list) out.set(+f.fundingRateTimestamp, +f.fundingRate);
    const oldest = Math.min(...list.map(f => +f.fundingRateTimestamp));
    if (list.length < 200 || oldest <= start) break;
    cursorEnd = oldest - 1;
  }
  return [...out.entries()].filter(([t]) => t >= start && t < end).sort((a, b) => a[0] - b[0]).map(([t, rate]) => ({ t, rate }));
}
/** Research run ideas-2026-12-11 for one pair (see lib/trading/sim/research-ideas.ts). */
async function ideas(symbol: string) {
  const start = IDEAS_FROM - 40 * DAY, end = Math.min(Date.now(), IDEAS_TO + 2 * DAY);
  const [h1, btc, funding] = await Promise.all([
    range(symbol, "60", start, end),
    symbol === "BTCUSDT" ? Promise.resolve([] as K[]) : range("BTCUSDT", "60", start, end),
    fundingHistory(symbol, IDEAS_FROM - 100 * DAY, IDEAS_TO),
  ]);
  const rows = ideaCandidates(h1, symbol === "BTCUSDT" ? h1 : btc, funding, IDEAS_FROM, IDEAS_TO, symbol === "BTCUSDT");
  await rest(`ha_research_mover?symbol=eq.${symbol}&variant=in.(${IDEAS_VARIANTS.join(",")})`, { method: "DELETE" });
  for (let i = 0; i < rows.length; i += 2000) await rest("ha_research_mover", { method: "POST", body: JSON.stringify(rows.slice(i, i + 2000).map(r => ({ ...r, symbol }))) });
  return { symbol, bars: h1.length, funding: funding.length, candidates: rows.length };
}

Deno.serve(async (req) => {
  const secret = req.headers.get("x-cron-secret") ?? "";
  if (secret.length < 32) return Response.json({ ok: false }, { status: 401 });
  const ok = await (await rest("rpc/ha_verify_cron_secret", { method: "POST", body: JSON.stringify({ p_secret: secret }), headers: { Prefer: "" } })).json().catch(() => false);
  if (ok !== true) return Response.json({ ok: false }, { status: 401 });
  const b = await req.json().catch(() => ({})) as { mode?: string; symbol?: string; tf?: string; from?: string; to?: string };
  try {
    if (b.mode === "trend-sim") return Response.json({ ok: true, ...(await trendSim(String(b.symbol), Date.parse(String(b.from)), Date.parse(String(b.to)))) });
    if (b.mode === "trend-select") return Response.json({ ok: true, ...(await trendSelect()) });
    if (b.mode === "scalp30-sim") return Response.json({ ok: true, ...(await scalp30Sim(String(b.symbol), Date.parse(String(b.from)), Date.parse(String(b.to)))) });
    if (b.mode === "swing-resim") return Response.json({ ok: true, ...(await swingResim(Date.parse(String(b.from)), Date.parse(String(b.to)), b.core === true, Number(b.cap) || undefined)) });
    if (b.mode === "ideas") return Response.json({ ok: true, ...(await ideas(String(b.symbol))) });
    if (b.mode === "swing-extra") return Response.json({ ok: true, ...(await swingExtra()) });
    if (b.mode === "mover") return Response.json({ ok: true, ...(await mover(String(b.symbol))) });
    if (b.mode === "select") return Response.json({ ok: true, ...(await selectEngine(String(b.engine))) });
    throw new Error("unknown mode");
  } catch (e) { console.error(String(e)); return Response.json({ ok: false, error: String(e).slice(0, 300) }, { status: 500 }); }
});
