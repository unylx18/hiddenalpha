// Supabase Edge Function `signal-engines` (verify_jwt = false; pg_cron with x-cron-secret).
// Publishes the two frequent signal categories to customers (rows in public.ha_signals):
//
//   body {mode: "slow"}  hourly at :03   -> "swing-4h"     (Swing 4J, research rule T4)
//   body {mode: "fast"}  every 5 minutes -> "intraday-15m" (Intraday 15m, research rule G2)
//
// Rules are the same frozen copies the shadow test uses (supabase/functions/shadow-scan):
//  swing-4h: at a 4h close, close beyond the prior 55-bar high/low -> entry at the next 1h open,
//    stop 3 x ATR14(4h), trailing: at every 4h close the stop moves to extreme - 3 x ATR, never back.
//    29 symbols, one open trade per symbol, max 5 per side. No fixed target.
//  intraday-15m: VWAP pullback inside the 1h EMA50 trend; limit entry at VWAP valid 3 bars,
//    stop max(0.7%, 1.5 ATR), target 2R, timeout 36 bars. 12 symbols, one open trade per symbol.
// Results are stored before fees (result_r, result_pct) like every other engine; the UI says so.
// Every write carries x-engine so the table guard lets only this engine touch its own rows.

declare const Deno: { env: { get(name: string): string | undefined }; serve(h: (req: Request) => Response | Promise<Response>): void };

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const BYBIT = "https://api.bybit.id";
const MIN = 60_000, H = 3_600_000, H4 = 4 * H;
const SLIP = 0.0002;
const SWING = "swing-4h", INTRA = "intraday-15m";
const SWING_UNIVERSE = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "BNBUSDT", "DOGEUSDT", "ADAUSDT", "AVAXUSDT",
  "LINKUSDT", "LTCUSDT", "DOTUSDT", "TRXUSDT", "BCHUSDT", "ETCUSDT", "ATOMUSDT", "NEARUSDT", "FILUSDT", "UNIUSDT",
  "AAVEUSDT", "XLMUSDT", "HBARUSDT", "ALGOUSDT", "ICPUSDT", "INJUSDT", "OPUSDT", "APTUSDT", "ARBUSDT", "SUIUSDT", "SANDUSDT"];
const INTRA_UNIVERSE = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "BNBUSDT", "DOGEUSDT", "ADAUSDT", "AVAXUSDT", "LINKUSDT", "SUIUSDT", "LTCUSDT", "DOTUSDT"];
const MAX_PER_SIDE = 5;
const M15 = 15 * MIN, DAY = 24 * H;
type Side = "LONG" | "SHORT";
type K = { t: number; o: number; h: number; l: number; c: number; v: number };

// ---------- IO ----------
async function rest(path: string, engine: string, init: RequestInit = {}) {
  const headers: Record<string, string> = { apikey: SERVICE_KEY, "Content-Type": "application/json", Prefer: "return=minimal", "x-engine": engine };
  if (!SERVICE_KEY.startsWith("sb_")) headers.Authorization = `Bearer ${SERVICE_KEY}`;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> ?? {}) } });
  if (!res.ok) throw new Error(`PostgREST ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}
const select = async <T>(engine: string, path: string) => (await rest(path, engine, { headers: { Prefer: "" } })).json() as Promise<T>;
const patch = (engine: string, id: string, body: Record<string, unknown>) =>
  rest(`ha_signals?id=eq.${id}`, engine, { method: "PATCH", body: JSON.stringify({ last_checked_at: new Date().toISOString(), ...body }) });
const insert = (engine: string, rows: Record<string, unknown>[]) => rows.length ? rest("ha_signals?on_conflict=symbol,timeframe,signal_at", engine,
  { method: "POST", body: JSON.stringify(rows), headers: { Prefer: "resolution=ignore-duplicates,return=minimal" } }) : null;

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
/** Closed candles only, oldest first. */
async function klines(symbol: string, interval: string, limit: number, now: number, start?: number, end?: number): Promise<K[]> {
  const ms = Number(interval) * MIN;
  const rows = (await bybit(`/v5/market/kline?category=linear&symbol=${symbol}&interval=${interval}&limit=${limit}${start ? `&start=${start}` : ""}${end ? `&end=${end}` : ""}`)) as string[][];
  return rows.map(r => ({ t: +r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] }))
    .filter(k => k.t + ms <= now).sort((a, b) => a.t - b.t);
}
async function inBatches<T>(items: T[], size: number, fn: (x: T) => Promise<unknown>) {
  for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(x => fn(x).catch(e => console.error(String(e)))));
}

// ---------- indicators ----------
const ema = (v: number[], p: number) => { const k = 2 / (p + 1), o: number[] = []; v.forEach((x, i) => o.push(i ? x * k + o[i - 1] * (1 - k) : x)); return o; };
function atr(c: K[], p = 14) {
  const o: number[] = [];
  c.forEach((x, i) => {
    const tr = i ? Math.max(x.h - x.l, Math.abs(x.h - c[i - 1].c), Math.abs(x.l - c[i - 1].c)) : x.h - x.l;
    o.push(i < p ? (i ? (o[i - 1] * i + tr) / (i + 1) : tr) : (o[i - 1] * (p - 1) + tr) / p);
  });
  return o;
}
function aggregate(rows: K[], from: number, to: number): K[] {
  const out: K[] = []; const need = to / from; let cur: K | null = null, n = 0;
  for (const r of rows) {
    const b = Math.floor(r.t / to) * to;
    if (!cur || cur.t !== b) { if (cur && n === need) out.push(cur); cur = { ...r, t: b }; n = 1; }
    else { cur.h = Math.max(cur.h, r.h); cur.l = Math.min(cur.l, r.l); cur.c = r.c; cur.v += r.v; n++; }
  }
  if (cur && n === need) out.push(cur);
  return out;
}
const iso = (t: number) => new Date(t).toISOString();
/** Leverage that a 1% account risk needs at this stop distance, capped at 5x like the rest of the app. */
const leverageFor = (entry: number, stop: number) => Math.min(5, Math.max(1, Math.ceil(1 / ((Math.abs(entry - stop) / entry) * 100))));
const result = (side: Side, entry: number, exit: number, risk: number) => {
  const dir = side === "LONG" ? 1 : -1;
  return { result_r: Number(((dir * (exit - entry)) / risk).toFixed(4)), result_pct: Number(((dir * (exit - entry)) / entry * 100).toFixed(4)) };
};

// ---------- Swing 4J ----------
type SwingRow = { id: string; symbol: string; side: Side; entry: string; stop: string; signal_at: string; status: string;
  filled_at: string | null; exit_level: string | null; extreme: string | null; last_checked_at: string | null; reasons: { stopDist?: number }[] | null };

async function swingSettle(row: SwingRow, now: number) {
  const long = row.side === "LONG", dir = long ? 1 : -1;
  const signalAt = Date.parse(row.signal_at);
  const stopDist = Math.abs(+row.entry - +row.stop);
  let filledAt = row.filled_at ? Date.parse(row.filled_at) : null;
  let entry = +row.entry, stop = row.exit_level ? +row.exit_level : +row.stop, initialStop = +row.stop;
  let extreme = row.extreme ? +row.extreme : entry;
  let from = filledAt && row.last_checked_at ? Math.floor(Date.parse(row.last_checked_at) / H) * H : signalAt;
  const [h1, b4] = await Promise.all([klines(row.symbol, "60", 1000, now, from, from + 999 * H), klines(row.symbol, "240", 400, now)]);
  const a4 = atr(b4), close4 = new Map(b4.map((k, i) => [k.t + H4, { h: k.h, l: k.l, atr: a4[i] }]));
  for (const k of h1) {
    if (k.t < from) continue;
    if (filledAt === null) {
      if (k.t !== signalAt) return patch(SWING, row.id, { status: "EXPIRED", closed_at: iso(k.t) });
      entry = k.o * (1 + dir * SLIP); filledAt = k.t; initialStop = entry - dir * stopDist; stop = initialStop; extreme = entry;
    }
    if (long ? k.l <= stop : k.h >= stop) {
      const exit = (long ? Math.min(k.o, stop) : Math.max(k.o, stop)) * (1 - dir * SLIP);
      const res = result(row.side, entry, exit, stopDist);
      return patch(SWING, row.id, { status: res.result_r > 0 ? "WIN" : "LOSS", entry, stop: initialStop, filled_at: iso(filledAt),
        closed_at: iso(k.t + H), exit_price: exit, exit_reason: stop === initialStop ? "stop" : "trail", exit_level: stop, extreme, ...res });
    }
    const bar4 = close4.get(k.t + H);
    if (bar4) {
      extreme = long ? Math.max(extreme, bar4.h) : Math.min(extreme, bar4.l);
      const trail = extreme - dir * 3 * bar4.atr;
      stop = long ? Math.max(stop, trail) : Math.min(stop, trail);
    }
    from = k.t + H;
  }
  if (filledAt === null) return;
  return patch(SWING, row.id, { status: "OPEN", entry, stop: initialStop, filled_at: iso(filledAt), exit_level: stop, extreme, last_checked_at: iso(from) });
}

async function swingScan(now: number, open: SwingRow[]) {
  const signalAt = Math.floor(now / H4) * H4;
  if (now - signalAt >= H) return 0;
  const busy = new Set(open.map(r => r.symbol));
  const found = new Map<string, Record<string, unknown>>();
  await inBatches(SWING_UNIVERSE.filter(s => !busy.has(s)), 6, async symbol => {
    const b = await klines(symbol, "240", 400, now);
    const i = b.length - 1;
    if (i < 300 || b[i].t + H4 !== signalAt) return;
    let hh = -Infinity, ll = Infinity;
    for (let j = i - 55; j < i; j++) { hh = Math.max(hh, b[j].h); ll = Math.min(ll, b[j].l); }
    const c = b[i].c, side: Side | null = c > hh ? "LONG" : c < ll ? "SHORT" : null;
    if (!side) return;
    const stopDist = 3 * atr(b)[i], dir = side === "LONG" ? 1 : -1, stop = c - dir * stopDist;
    found.set(symbol, { engine: SWING, source: "live", symbol, timeframe: "4h", side, entry: c, stop, take_profit: null,
      exit_level: stop, leverage: leverageFor(c, stop), confidence: 50, status: "PENDING",
      signal_at: iso(signalAt), bar_time: iso(b[i].t), valid_until: iso(signalAt + H),
      reasons: [`Close 4 jam ${side === "LONG" ? "di atas high" : "di bawah low"} 55 candle (${side === "LONG" ? hh : ll})`, "Stop 3× ATR 4 jam, lalu trailing mengikuti harga"] });
  });
  const perSide = (s: Side) => open.filter(r => r.side === s).length;
  const rows: Record<string, unknown>[] = [];
  for (const symbol of SWING_UNIVERSE) {
    const row = found.get(symbol);
    if (!row) continue;
    const side = row.side as Side;
    if (perSide(side) + rows.filter(x => x.side === side).length >= MAX_PER_SIDE) continue;
    rows.push(row);
  }
  await insert(SWING, rows);
  return rows.length;
}

// ---------- Intraday 15m ----------
type IntraRow = { id: string; symbol: string; side: Side; entry: string; stop: string; take_profit: string; signal_at: string; status: string };

function vwapPullback(c: K[]) {
  const i = c.length - 1;
  if (i < 60) return null;
  let day = -1, pv = 0, vv = 0, vwap = c[i].c;
  for (const x of c) { const d = Math.floor(x.t / DAY); if (d !== day) { day = d; pv = 0; vv = 0; } const tp = (x.h + x.l + x.c) / 3; pv += tp * x.v; vv += x.v; vwap = vv ? pv / vv : x.c; }
  const h1 = aggregate(c, M15, H).filter(x => x.t + H <= c[i].t + M15);
  const j = h1.length - 1;
  if (j < 55) return null;
  const e = ema(h1.map(x => x.c), 50), slope = (e[j] - e[j - 5]) / e[j];
  const k = c[i], a = atr(c)[i], d = Math.max(vwap * 0.007, a * 1.5);
  if (slope > 0.002 && k.c > e[j] && k.l > vwap && k.l - vwap < 0.5 * a) return { side: "LONG" as Side, entry: vwap, stop: vwap - d, tp: vwap + 2 * d };
  if (slope < -0.002 && k.c < e[j] && k.h < vwap && vwap - k.h < 0.5 * a) return { side: "SHORT" as Side, entry: vwap, stop: vwap + d, tp: vwap - 2 * d };
  return null;
}

async function intraSettle(row: IntraRow, now: number) {
  const signalAt = Date.parse(row.signal_at), long = row.side === "LONG";
  const entry = +row.entry, stop = +row.stop, tp = +row.take_profit, risk = Math.abs(entry - stop);
  const bars = (await klines(row.symbol, "15", 60, now, signalAt, signalAt + 59 * M15)).filter(k => k.t >= signalAt);
  let filled = -1;
  for (let j = 0; j < bars.length && j < 3; j++) if (bars[j].l <= entry && entry <= bars[j].h) { filled = j; break; }
  if (filled < 0) return bars.length >= 3 ? patch(INTRA, row.id, { status: "EXPIRED", closed_at: iso(bars[2].t + M15) }) : undefined;
  let status: "WIN" | "LOSS" | "TIMEOUT" | null = null, exit = 0, reason = "", k = filled;
  for (; k < bars.length; k++) {
    const b = bars[k];
    if (long ? b.l <= stop : b.h >= stop) { status = "LOSS"; exit = stop; reason = "stop"; break; }
    if (k > filled && (long ? b.h >= tp : b.l <= tp)) { status = "WIN"; exit = tp; reason = "target"; break; }
    if (k - filled >= 36) { exit = b.c; reason = "time"; status = "TIMEOUT"; break; }
  }
  const filledAt = iso(bars[filled].t);
  if (!status) return row.status === "OPEN" ? undefined : patch(INTRA, row.id, { status: "OPEN", filled_at: filledAt });
  const res = result(row.side, entry, exit, risk);
  return patch(INTRA, row.id, { status, filled_at: filledAt, closed_at: iso(bars[k].t + M15), exit_price: exit, exit_reason: reason, ...res });
}

async function intraScan(now: number, busy: Set<string>) {
  const barClose = Math.floor(now / M15) * M15;
  if (now - barClose >= 5 * MIN) return 0;
  const rows: Record<string, unknown>[] = [];
  await inBatches(INTRA_UNIVERSE.filter(s => !busy.has(s)), 6, async symbol => {
    const c = await klines(symbol, "15", 1000, now);
    if (!c.length || c.at(-1)!.t + M15 !== barClose) return;
    const o = vwapPullback(c);
    if (!o) return;
    rows.push({ engine: INTRA, source: "live", symbol, timeframe: "15m", side: o.side, entry: o.entry, stop: o.stop, take_profit: o.tp,
      leverage: leverageFor(o.entry, o.stop), confidence: 50, status: "PENDING", signal_at: iso(barClose), bar_time: iso(barClose - M15),
      valid_until: iso(barClose + 3 * M15),
      reasons: [`Pullback ke VWAP harian searah tren 1 jam (${o.side === "LONG" ? "naik" : "turun"})`, "Entry limit di VWAP, target 2× jarak stop"] });
  });
  await insert(INTRA, rows);
  return rows.length;
}

// ---------- runs ----------
async function slow(now: number) {
  const cols = "id,symbol,side,entry,stop,signal_at,status,filled_at,exit_level,extreme,last_checked_at,reasons";
  const q = `ha_signals?select=${cols}&engine=eq.${SWING}&source=eq.live&status=in.(PENDING,OPEN)&limit=200`;
  const active = await select<SwingRow[]>(SWING, q);
  await inBatches(active, 5, r => swingSettle(r, now));
  const still = await select<SwingRow[]>(SWING, q);
  return { settled: active.length, inserted: await swingScan(now, still) };
}
async function fast(now: number) {
  const q = `ha_signals?select=id,symbol,side,entry,stop,take_profit,signal_at,status&engine=eq.${INTRA}&source=eq.live&status=in.(PENDING,OPEN)&limit=200`;
  const active = await select<IntraRow[]>(INTRA, q);
  await inBatches(active, 6, r => intraSettle(r, now));
  const still = await select<IntraRow[]>(INTRA, q);
  return { settled: active.length, inserted: await intraScan(now, new Set(still.map(r => r.symbol))) };
}

Deno.serve(async (req) => {
  const secret = req.headers.get("x-cron-secret") ?? "";
  if (secret.length < 32) return Response.json({ ok: false }, { status: 401 });
  const ok = await rest("rpc/ha_verify_cron_secret", SWING, { method: "POST", body: JSON.stringify({ p_secret: secret }), headers: { Prefer: "" } }).then(r => r.json()).catch(() => false);
  if (ok !== true) return Response.json({ ok: false }, { status: 401 });
  const body = await req.json().catch(() => ({})) as { mode?: string };
  const now = Date.now();
  try { return Response.json({ ok: true, mode: body.mode === "fast" ? "fast" : "slow", ...(body.mode === "fast" ? await fast(now) : await slow(now)) }); }
  catch (e) { return Response.json({ ok: false, error: String(e).slice(0, 300) }, { status: 500 }); }
});
