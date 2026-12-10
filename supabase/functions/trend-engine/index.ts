// Supabase Edge Function `trend-engine` (verify_jwt = false; pg_cron calls it hourly at :05
// with x-cron-secret). Publishes and manages the "trend-d1" signals.
//
// Rule T1 from scripts/research-trend.ts (passed the holdout gate on 3 Dec 2026):
//   - at each daily close (00:00 UTC): daily close above the highest high of the prior
//     20 days -> LONG; below the lowest low of the prior 20 days -> SHORT;
//   - entry at the next 1h open; initial stop 2 x ATR14 (daily) from entry;
//   - exit when the stop is hit (checked on 1h candles; a gap through the stop fills at the candle open).
//     Since 10 Dec 2026 the stop steps every daily close to the prior 10-day low (long) / high (short),
//     only ever tighter (research: lib/trading/sim/research-trend-exit.ts, variant ch10). It used to wait
//     for a daily close through that channel.
//   - one open trade per symbol, at most 5 per side, symbols in the fixed research order.
// The correlation cap counts this engine's own book. Trend shorts do not consume
// the swing or intraday cap, and those books do not consume the trend cap.
// Every write carries the header x-engine: trend-d1 (the table guard only lets this engine
// touch trend rows).
// The protective stop moves to breakeven (entry ± 0.15%) once price trades +1R.
// Deploy with scripts/build-trend-edge.sh (bundles the lib imports into one file).
import { EXIT_PROFILES, blendedR, statusForClose, stepExit } from "../../../lib/trading/v2/exit-policy.ts";
import { INITIAL_STOP, initialStop } from "../../../lib/trading/v2/initial-stop.ts";
import { correlationAllows } from "../../../lib/trading/v2/correlation-cap.ts";
import type { ExitState } from "../../../lib/trading/v2/exit-policy.ts";

declare const Deno: { env: { get(name: string): string | undefined }; serve(h: (req: Request) => Response | Promise<Response>): void };

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const BYBIT = "https://api.bybit.id";
const ENGINE = "trend-d1";
const H = 3_600_000, DAY = 86_400_000;
const MAX_PER_SIDE = 5;
/** Research universe (TON had no data and is excluded). Order matters for the side cap. */
const UNIVERSE = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "BNBUSDT", "DOGEUSDT", "ADAUSDT", "AVAXUSDT",
  "LINKUSDT", "LTCUSDT", "DOTUSDT", "TRXUSDT", "BCHUSDT", "ETCUSDT", "ATOMUSDT", "NEARUSDT", "FILUSDT", "UNIUSDT",
  "AAVEUSDT", "XLMUSDT", "HBARUSDT", "ALGOUSDT", "ICPUSDT", "INJUSDT", "OPUSDT", "APTUSDT", "ARBUSDT", "SUIUSDT", "SANDUSDT"];

type Side = "LONG" | "SHORT";
type K = { t: number; o: number; h: number; l: number; c: number };
type Row = { id: string; symbol: string; side: Side; entry: string; stop: string; filled_at: string; last_checked_at: string | null;
  current_stop: string | null; stop_phase: ExitState["phase"] | null; reached_1r: boolean | null };

// ---------- IO ----------
async function rest(path: string, init: RequestInit = {}) {
  const headers: Record<string, string> = { apikey: SERVICE_KEY, "Content-Type": "application/json", "x-engine": ENGINE, Prefer: "return=minimal" };
  if (!SERVICE_KEY.startsWith("sb_")) headers.Authorization = `Bearer ${SERVICE_KEY}`;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> ?? {}) } });
  if (!res.ok) throw new Error(`PostgREST ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}
async function bybit(path: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(`${BYBIT}${path}`, { signal: AbortSignal.timeout(10_000) });
      const j = await res.json() as { retCode: number; retMsg: string; result: { list?: unknown[] } };
      if (j.retCode !== 0) throw new Error(j.retMsg);
      return j.result.list ?? [];
    } catch (e) { if (attempt >= 2) throw e; await new Promise(r => setTimeout(r, 800 * (attempt + 1))); }
  }
}
/** Candles oldest first. `closedOnly` drops the candle that is still forming. */
async function klines(symbol: string, interval: "60" | "D", limit: number, now: number, start?: number, closedOnly = true): Promise<K[]> {
  const ms = interval === "D" ? DAY : H;
  const rows = (await bybit(`/v5/market/kline?category=linear&symbol=${symbol}&interval=${interval}&limit=${limit}${start ? `&start=${start}` : ""}`)) as string[][];
  return rows.map(r => ({ t: +r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4] }))
    .filter(k => !closedOnly || k.t + ms <= now).sort((a, b) => a.t - b.t);
}

// ---------- indicators (same formulas as the research harness) ----------
function atr(c: K[], p = 14) {
  const o: number[] = [];
  for (let i = 0; i < c.length; i++) {
    const tr = i ? Math.max(c[i].h - c[i].l, Math.abs(c[i].h - c[i - 1].c), Math.abs(c[i].l - c[i - 1].c)) : c[i].h - c[i].l;
    o.push(i < p ? (i ? (o[i - 1] * i + tr) / (i + 1) : tr) : (o[i - 1] * (p - 1) + tr) / p);
  }
  return o;
}
/** Highest high / lowest low of the `look` bars before index i. */
function channel(d: K[], i: number, look: number) {
  let hh = -Infinity, ll = Infinity;
  for (let j = Math.max(0, i - look); j < i; j++) { hh = Math.max(hh, d[j].h); ll = Math.min(ll, d[j].l); }
  return { hh, ll };
}

// ---------- manage open trades ----------
async function settle(row: Row, now: number) {
  const long = row.side === "LONG", dir = long ? 1 : -1;
  const entry = +row.entry, initialStop = +row.stop;
  const from = Date.parse(row.last_checked_at ?? row.filled_at);
  const profile = EXIT_PROFILES["trend-d1"];
  let state: ExitState = {
    side: row.side, entry, initialStop, stop: row.current_stop ? +row.current_stop : initialStop,
    phase: row.stop_phase ?? "initial", extreme: entry, partialPrice: null,
    reached1R: row.reached_1r === true, filledAt: Date.parse(row.filled_at),
  };
  const [bars, daily] = await Promise.all([
    klines(row.symbol, "60", 1000, now, from),
    klines(row.symbol, "D", 40, now),
  ]);
  const close = async (at: number, price: number, reason: "stop" | "breakeven" | "trail" | "channel") => {
    const r = reason === "channel"
      ? (dir * (price - entry)) / Math.abs(entry - initialStop)
      : blendedR(state, price, profile.partialFraction);
    await rest(`ha_signals?id=eq.${row.id}`, { method: "PATCH", body: JSON.stringify({
      status: reason === "channel" ? (r > 0 ? "WIN" : "LOSS") : statusForClose(reason, r),
      exit_reason: reason, exit_price: price, closed_at: new Date(at).toISOString(),
      result_r: Number(r.toFixed(4)), result_pct: Number(((dir * (price - entry)) / entry * 100).toFixed(4)),
      current_stop: state.stop, stop_phase: state.phase, reached_1r: state.reached1R,
      last_checked_at: new Date(at).toISOString(),
    }) });
    return { closed: true, reason, r };
  };
  let checked = from;
  let stopMoved = false;
  /** Move the stop to the 10-day channel that ends before daily index `upTo`, only tighter. */
  const stepToChannel = (d: K[], upTo: number) => {
    const { hh, ll } = channel(d, upTo, 10);
    const level = long ? ll : hh;
    if (!Number.isFinite(level) || !(long ? level > state.stop : level < state.stop)) return false;
    state = { ...state, stop: level, phase: "trailing" };
    return true;
  };
  for (const b of bars) {
    if (b.t < from) continue;
    const step = stepExit(state, { open: b.o, high: b.h, low: b.l, close: b.c, time: b.t, durationMs: H }, 0, profile, null);
    state = step.state;
    if (step.stopMoved) stopMoved = true;
    if (step.close) return close(b.t + H, step.close.price, step.close.reason === "breakeven" ? "breakeven" : step.close.reason === "trail" ? "trail" : "stop");
    const end = b.t + H;
    if (end % DAY === 0) {
      const i = daily.findIndex(d => d.t + DAY === end);
      if (i >= 9 && stepToChannel(daily, i + 1)) stopMoved = true;
    }
    checked = end;
  }
  // The 1h cursor can be past a daily close the minute watcher already consumed; step from the last closed day too.
  if (daily.length >= 10 && daily[daily.length - 1].t + DAY > Date.parse(row.filled_at) && stepToChannel(daily, daily.length)) stopMoved = true;
  const exitLevel = state.stop;
  await rest(`ha_signals?id=eq.${row.id}`, { method: "PATCH", body: JSON.stringify({
    last_checked_at: new Date(checked).toISOString(), exit_level: exitLevel,
    current_stop: state.stop, stop_phase: state.phase, reached_1r: state.reached1R,
    ...(stopMoved ? { stop_updated_at: new Date(checked).toISOString() } : {}),
  }) });
  return { closed: false };
}

// ---------- new signals after the daily close ----------
async function scan(now: number, open: { symbol: string; side: Side }[]) {
  const dayClose = Math.floor(now / DAY) * DAY; // today's 00:00 UTC = the daily candle that just closed
  const inserts: Record<string, unknown>[] = [];
  const count = (s: Side) => open.filter(x => x.side === s).length + inserts.filter(x => x.side === s).length;
  const busy = new Set(open.map(x => x.symbol));
  const live = await (await rest("ha_signals?select=symbol,side,engine&source=eq.live&status=in.(PENDING,OPEN)&limit=300", { headers: { Prefer: "" } })).json() as { symbol: string; side: Side; engine?: string }[];
  const accepted: { symbol: string; side: Side; engine: string }[] = [];
  for (const symbol of UNIVERSE) {
    if (busy.has(symbol)) continue;
    try {
      const d = await klines(symbol, "D", 260, now);
      const i = d.length - 1;
      if (i < 210 || d[i].t + DAY !== dayClose) continue;
      const { hh, ll } = channel(d, i, 20), c = d[i].c;
      const side: Side | null = c > hh ? "LONG" : c < ll ? "SHORT" : null;
      if (!side || count(side) >= MAX_PER_SIDE) continue;
      if (!correlationAllows([...live, ...accepted], { symbol, side, engine: ENGINE })) continue;
      const a = atr(d)[i];
      // Entry: open of the 00:00 UTC hourly candle (the first price after the decision).
      const h1 = await klines(symbol, "60", 2, now, dayClose, false);
      const entry = h1.find(k => k.t === dayClose)?.o ?? c;
      const stopProfile = INITIAL_STOP["trend-d1"];
      const chosen = initialStop({
        side, entry, atr: a,
        priorBars: d.slice(Math.max(0, i - stopProfile.structureLookback), i),
        profile: stopProfile,
      });
      const dist = chosen.distance;
      const stop = chosen.stop;
      const { hh: h10, ll: l10 } = channel(d, i + 1, 10);
      const stopPct = (dist / entry) * 100;
      inserts.push({
        engine: ENGINE, source: "live", symbol, timeframe: "1d", side, entry, stop, take_profit: null,
        exit_level: side === "LONG" ? l10 : h10, current_stop: stop, stop_phase: "initial",
        leverage: Math.min(5, Math.max(1, Math.ceil(1 / stopPct))),
        confidence: 50, status: "OPEN", signal_at: new Date(dayClose).toISOString(), filled_at: new Date(dayClose).toISOString(),
        last_checked_at: new Date(dayClose).toISOString(), bar_time: new Date(d[i].t).toISOString(),
        reasons: [
          side === "LONG" ? "Close harian menembus high 20 hari" : "Close harian menembus low 20 hari",
          `Stop awal ${stopPct.toFixed(1)}% (struktur atau 1,5× ATR, maks 6%), pindah ke breakeven setelah +1R`,
          side === "LONG" ? "Stop digeser tiap hari ke low 10 hari (hanya naik)" : "Stop digeser tiap hari ke high 10 hari (hanya turun)",
        ],
      });
      busy.add(symbol);
      accepted.push({ symbol, side, engine: ENGINE });
    } catch (e) { console.error("scan", symbol, String(e)); }
  }
  if (inserts.length) await rest("ha_signals?on_conflict=symbol,timeframe,signal_at", {
    method: "POST", body: JSON.stringify(inserts), headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
  });
  return inserts.length;
}

async function run(now: number) {
  const rows = await (await rest(`ha_signals?select=id,symbol,side,entry,stop,filled_at,last_checked_at,current_stop,stop_phase,reached_1r&engine=eq.${ENGINE}&status=eq.OPEN&limit=100`, { headers: { Prefer: "" } })).json() as Row[];
  let closed = 0;
  const stillOpen: { symbol: string; side: Side }[] = [];
  for (const row of rows) {
    try { const r = await settle(row, now); if (r.closed) closed++; else stillOpen.push({ symbol: row.symbol, side: row.side }); }
    catch (e) { console.error("settle", row.symbol, String(e)); stillOpen.push({ symbol: row.symbol, side: row.side }); }
  }
  // Scan once per day, only in the first hour after 00:00 UTC, so the published entry (the 00:00
  // open) is still close to the price a subscriber can get. The unique key makes reruns harmless.
  const scanned = now % DAY < H ? await scan(now, stillOpen) : 0;
  return { open: rows.length, closed, published: scanned };
}

Deno.serve(async (req) => {
  const secret = req.headers.get("x-cron-secret") ?? "";
  if (secret.length < 32) return Response.json({ ok: false }, { status: 401 });
  const ok = await (await rest("rpc/ha_verify_cron_secret", { method: "POST", body: JSON.stringify({ p_secret: secret }), headers: { Prefer: "" } })).json().catch(() => false);
  if (ok !== true) return Response.json({ ok: false }, { status: 401 });
  try { return Response.json({ ok: true, ...(await run(Date.now())) }); }
  catch (e) { return Response.json({ ok: false, error: String(e).slice(0, 300) }, { status: 500 }); }
});
