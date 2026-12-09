// Supabase Edge Function `shadow-scan` (verify_jwt = false; pg_cron with x-cron-secret).
// Forward test round 6: candidate rules run on live Bybit data WITHOUT being shown to customers.
// Rows go to public.ha_shadow_signals (service role only); admins see results on /admin.
//
//   body {mode: "slow"}  hourly at :02  -> SW4 (swing 4h)
//   body {mode: "fast"}  every 5 minutes -> SC5 (scalp 5m) and IN15 (intraday 15m)
//
// Rules are copied 1:1 from the research harnesses (docs/signal-engine-replay.md):
//  SW4 = round 5 T4 (scripts/research-trend.ts): at a 4h close, close above the highest high of
//        the prior 55 4h bars -> LONG (mirror SHORT). Entry at the next 1h open (+0.02% slippage),
//        stop 3 x ATR14(4h), chandelier trail: at every 4h close the stop moves to
//        extreme since entry - 3 x ATR14(4h), never backwards. Stop checked on 1h candles; a gap
//        through the stop fills at the open. 29 symbols, one trade per symbol, max 5 per side.
//  SC5 / IN15 = round 3 G2 (scripts/research-scalp.ts) on 5m / 15m: inside a 1h EMA50 trend
//        (slope over 5 h1 bars beyond +-0.2%) the bar holds above (below) the day's VWAP within
//        0.5 ATR -> limit entry at VWAP valid 3 bars; stop max(0.7% of price, 1.5 ATR), take-profit
//        2R (resting limit), timeout 36 bars. Stop and target in one bar = LOSS; in the fill bar
//        only the stop counts. 12 symbols, one trade per symbol per rule.
//  GD4 = gold research round 2 H4-don20 (scripts/research-gold.mjs) on XAUUSDT: at a 4h close, close above
//        the highest high of the prior 20 4h bars with 4h EMA50 > EMA200 -> LONG (mirror SHORT). Entry at the
//        next 1h open (+slippage), stop 2 x ATR14(4h). Stop to breakeven at +1R, half off at +1.5R (limit),
//        then trail 3 x ATR14(4h) from the extreme; time stop after 120 4h bars. Holdout (Mar–Dec 2026):
//        30 trades, +0.21R, PF 1.49, not significant yet; that is why it runs here first.
// Costs: taker 0.055%, maker 0.02%, +0.02% slippage on stops; every funding settlement while open.
// Promotion gate (pre-registered): >= 50 closed, avg net R > 0, profit factor >= 1.1.

declare const Deno: { env: { get(name: string): string | undefined }; serve(h: (req: Request) => Response | Promise<Response>): void };

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const BYBIT = "https://api.bybit.id";
const MIN = 60_000, H = 3_600_000, H4 = 4 * H, DAY = 86_400_000;
const TAKER = 0.00055, MAKER = 0.0002, SLIP = 0.0002;
const SWING_UNIVERSE = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "BNBUSDT", "DOGEUSDT", "ADAUSDT", "AVAXUSDT",
  "LINKUSDT", "LTCUSDT", "DOTUSDT", "TRXUSDT", "BCHUSDT", "ETCUSDT", "ATOMUSDT", "NEARUSDT", "FILUSDT", "UNIUSDT",
  "AAVEUSDT", "XLMUSDT", "HBARUSDT", "ALGOUSDT", "ICPUSDT", "INJUSDT", "OPUSDT", "APTUSDT", "ARBUSDT", "SUIUSDT", "SANDUSDT"];
const FAST_UNIVERSE = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "BNBUSDT", "DOGEUSDT", "ADAUSDT", "AVAXUSDT", "LINKUSDT", "SUIUSDT", "LTCUSDT", "DOTUSDT"];
const SWING_MAX_PER_SIDE = 5;
type Side = "LONG" | "SHORT";
type K = { t: number; o: number; h: number; l: number; c: number; v: number };
type FastRule = "SC5" | "IN15";
const FAST: Record<FastRule, { tf: string; ms: number }> = { SC5: { tf: "5", ms: 5 * MIN }, IN15: { tf: "15", ms: 15 * MIN } };

// ---------- IO ----------
async function rest(path: string, init: RequestInit = {}) {
  const headers: Record<string, string> = { apikey: SERVICE_KEY, "Content-Type": "application/json", Prefer: "return=minimal" };
  if (!SERVICE_KEY.startsWith("sb_")) headers.Authorization = `Bearer ${SERVICE_KEY}`;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> ?? {}) } });
  if (!res.ok) throw new Error(`PostgREST ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}
const select = async <T>(path: string) => (await rest(path, { headers: { Prefer: "" } })).json() as Promise<T>;
const patch = (id: string, body: Record<string, unknown>) => rest(`ha_shadow_signals?id=eq.${id}`, { method: "PATCH", body: JSON.stringify(body) });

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
  const ms = interval === "D" ? DAY : Number(interval) * MIN;
  const rows = (await bybit(`/v5/market/kline?category=linear&symbol=${symbol}&interval=${interval}&limit=${limit}${start ? `&start=${start}` : ""}${end ? `&end=${end}` : ""}`)) as string[][];
  return rows.map(r => ({ t: +r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4], v: +r[5] }))
    .filter(k => k.t + ms <= now).sort((a, b) => a.t - b.t);
}
async function fundingCost(symbol: string, side: Side, entry: number, from: number, to: number) {
  const rows = (await bybit(`/v5/market/funding/history?category=linear&symbol=${symbol}&limit=200&startTime=${from}&endTime=${to}`)) as { fundingRate: string; fundingRateTimestamp: string }[];
  const dir = side === "LONG" ? 1 : -1;
  return rows.filter(x => +x.fundingRateTimestamp > from && +x.fundingRateTimestamp <= to).reduce((s, x) => s + dir * +x.fundingRate * entry, 0);
}
async function inBatches<T>(items: T[], size: number, fn: (x: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(x => fn(x).catch(e => console.error(String(e)))));
}

// ---------- indicators (same formulas as the research harnesses) ----------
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

// ---------- SW4: swing 4h breakout with chandelier trail ----------
type SwingRow = { id: string; symbol: string; side: Side; entry: string; stop: string; signal_at: string; status: "PENDING" | "OPEN";
  filled_at: string | null; stop_current: string | null; extreme: string | null; checked_until: string | null; context: { stopDist: number } };

async function swingScan(now: number, open: SwingRow[]) {
  const signalAt = Math.floor(now / H4) * H4;
  if (now - signalAt >= H) return 0; // only in the first run after a 4h close
  const busy = new Set(open.map(r => r.symbol));
  const perSide = (s: Side) => open.filter(r => r.side === s).length;
  const found = new Map<string, Record<string, unknown>>();
  await inBatches(SWING_UNIVERSE.filter(s => !busy.has(s)), 6, async symbol => {
    const b = await klines(symbol, "240", 400, now);
    const i = b.length - 1;
    if (i < 300 || b[i].t + H4 !== signalAt) return;
    let hh = -Infinity, ll = Infinity;
    for (let j = i - 55; j < i; j++) { hh = Math.max(hh, b[j].h); ll = Math.min(ll, b[j].l); }
    const c = b[i].c, side: Side | null = c > hh ? "LONG" : c < ll ? "SHORT" : null;
    if (!side) return;
    const stopDist = 3 * atr(b)[i], dir = side === "LONG" ? 1 : -1;
    found.set(symbol, { rule: "SW4", timeframe: "4h", symbol, side, entry: c, stop: c - dir * stopDist, take_profit: null,
      signal_at: iso(signalAt), context: { stopDist, channel: side === "LONG" ? hh : ll, close: c } });
  });
  const inserts: Record<string, unknown>[] = [];
  for (const symbol of SWING_UNIVERSE) { // fixed order, like the research side cap
    const row = found.get(symbol);
    if (!row) continue;
    const side = row.side as Side;
    if (perSide(side) + inserts.filter(x => x.side === side).length >= SWING_MAX_PER_SIDE) continue;
    inserts.push(row);
  }
  if (inserts.length) await rest("ha_shadow_signals?on_conflict=rule,symbol,signal_at", {
    method: "POST", body: JSON.stringify(inserts), headers: { Prefer: "resolution=ignore-duplicates,return=minimal" } });
  return inserts.length;
}

async function swingSettle(row: SwingRow, now: number) {
  const long = row.side === "LONG", dir = long ? 1 : -1;
  const signalAt = Date.parse(row.signal_at), stopDist = Number(row.context.stopDist);
  let filledAt = row.filled_at ? Date.parse(row.filled_at) : null;
  let entry = Number(row.entry), stop = row.stop_current ? Number(row.stop_current) : Number(row.stop);
  let extreme = row.extreme ? Number(row.extreme) : entry;
  let from = row.checked_until ? Date.parse(row.checked_until) : signalAt;
  const [h1, b4] = await Promise.all([klines(row.symbol, "60", 1000, now, from, from + 999 * H), klines(row.symbol, "240", 400, now)]);
  const a4 = atr(b4), close4 = new Map(b4.map((k, i) => [k.t + H4, { h: k.h, l: k.l, atr: a4[i] }]));
  for (const k of h1) {
    if (k.t < from) continue;
    if (filledAt === null) {
      if (k.t !== signalAt) return patch(row.id, { status: "EXPIRED", closed_at: iso(k.t), exit_reason: "missing-bar" });
      entry = k.o * (1 + dir * SLIP); filledAt = k.t; stop = entry - dir * stopDist; extreme = entry;
    }
    if (long ? k.l <= stop : k.h >= stop) {
      const exit = (long ? Math.min(k.o, stop) : Math.max(k.o, stop)) * (1 - dir * SLIP);
      const r = ((exit - entry) * dir) / stopDist;
      const fund = await fundingCost(row.symbol, row.side, entry, filledAt, k.t + H);
      return patch(row.id, { status: r > 0 ? "WIN" : "LOSS", entry, filled_at: iso(filledAt), closed_at: iso(k.t + H), exit_price: exit,
        exit_reason: "trail", stop_current: stop, extreme, checked_until: iso(k.t + H),
        result_r: Number(r.toFixed(4)), fee_r: Number(((TAKER * entry + TAKER * exit) / stopDist).toFixed(4)), funding_r: Number((fund / stopDist).toFixed(4)) });
    }
    const bar4 = close4.get(k.t + H);
    if (bar4) {
      extreme = long ? Math.max(extreme, bar4.h) : Math.min(extreme, bar4.l);
      const trail = extreme - dir * 3 * bar4.atr;
      stop = long ? Math.max(stop, trail) : Math.min(stop, trail);
    }
    from = k.t + H;
  }
  if (filledAt === null) return; // the entry bar has not closed yet
  return patch(row.id, { status: "OPEN", entry, filled_at: iso(filledAt), stop_current: stop, extreme, checked_until: iso(from) });
}

// ---------- GD4: gold 4h breakout (XAUUSDT) ----------
const GOLD = "XAUUSDT";
type GoldCtx = { stopDist: number; be?: boolean; partial?: number | null };
async function goldScan(now: number, open: SwingRow[]) {
  const signalAt = Math.floor(now / H4) * H4;
  if (now - signalAt >= H || open.length) return 0;
  const b = await klines(GOLD, "240", 400, now);
  const i = b.length - 1;
  if (i < 250 || b[i].t + H4 !== signalAt) return 0;
  let hh = -Infinity, ll = Infinity;
  for (let j = i - 20; j < i; j++) { hh = Math.max(hh, b[j].h); ll = Math.min(ll, b[j].l); }
  const cl = b.map(k => k.c), e50 = ema(cl, 50)[i], e200 = ema(cl, 200)[i], c = b[i].c;
  const side: Side | null = c >= hh && e50 > e200 ? "LONG" : c <= ll && e50 < e200 ? "SHORT" : null;
  if (!side) return 0;
  const stopDist = 2 * atr(b)[i], dir = side === "LONG" ? 1 : -1;
  await rest("ha_shadow_signals?on_conflict=rule,symbol,signal_at", { method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify([{ rule: "GD4", timeframe: "4h", symbol: GOLD, side, entry: c, stop: c - dir * stopDist, take_profit: null,
      signal_at: iso(signalAt), context: { stopDist, channel: side === "LONG" ? hh : ll, close: c } }]) });
  return 1;
}
async function goldSettle(row: SwingRow, now: number) {
  const long = row.side === "LONG", dir = long ? 1 : -1, ctx = row.context as GoldCtx;
  const signalAt = Date.parse(row.signal_at), stopDist = Number(ctx.stopDist);
  let filledAt = row.filled_at ? Date.parse(row.filled_at) : null;
  let entry = Number(row.entry), stop = row.stop_current ? Number(row.stop_current) : Number(row.stop);
  let extreme = row.extreme ? Number(row.extreme) : entry, be = Boolean(ctx.be), partial = ctx.partial ?? null;
  let from = row.checked_until ? Date.parse(row.checked_until) : signalAt;
  const [h1, b4] = await Promise.all([klines(row.symbol, "60", 1000, now, from, from + 999 * H), klines(row.symbol, "240", 400, now)]);
  const a4 = atr(b4), atrAt = new Map(b4.map((k, i) => [k.t + H4, a4[i]]));
  let trailAtr = a4.length ? a4[a4.length - 1] : stopDist / 2;
  const close = async (exit: number, t: number, reason: string) => {
    const half = partial != null ? 0.5 : 0;
    const gross = half * dir * ((partial ?? entry) - entry) + (1 - half) * dir * (exit - entry);
    const fees = entry * TAKER + half * entry * MAKER + (1 - half) * exit * TAKER;
    const fund = await fundingCost(row.symbol, row.side, entry, filledAt!, t);
    const r = gross / stopDist;
    return patch(row.id, { status: r - fees / stopDist - fund / stopDist > 0 ? "WIN" : "LOSS", entry, filled_at: iso(filledAt!), closed_at: iso(t),
      exit_price: exit, exit_reason: reason, stop_current: stop, extreme, checked_until: iso(t), context: { ...ctx, be, partial },
      result_r: Number(r.toFixed(4)), fee_r: Number((fees / stopDist).toFixed(4)), funding_r: Number((fund / stopDist).toFixed(4)) });
  };
  for (const k of h1) {
    if (k.t < from) continue;
    if (filledAt === null) {
      if (k.t !== signalAt) return patch(row.id, { status: "EXPIRED", closed_at: iso(k.t), exit_reason: "missing-bar" });
      entry = k.o * (1 + dir * SLIP); filledAt = k.t; stop = entry - dir * stopDist; extreme = entry;
    }
    if (long ? k.l <= stop : k.h >= stop) return close((long ? Math.min(k.o, stop) : Math.max(k.o, stop)) * (1 - dir * SLIP), k.t + H, be ? "trail" : "stop");
    extreme = long ? Math.max(extreme, k.h) : Math.min(extreme, k.l);
    const fav = dir * (extreme - entry) / stopDist;
    if (!be && fav >= 1) { be = true; stop = long ? Math.max(stop, entry) : Math.min(stop, entry); }
    if (partial == null && fav >= 1.5) partial = entry + dir * 1.5 * stopDist;
    const a = atrAt.get(k.t + H); if (a) trailAtr = a;
    if (be) { const t = extreme - dir * 3 * trailAtr; stop = long ? Math.max(stop, t) : Math.min(stop, t); }
    from = k.t + H;
    if (from - filledAt >= 120 * H4) return close(k.c, from, "time");
  }
  if (filledAt === null) return;
  return patch(row.id, { status: "OPEN", entry, filled_at: iso(filledAt), stop_current: stop, extreme, checked_until: iso(from), context: { ...ctx, be, partial } });
}

// ---------- SC5 / IN15: VWAP pullback in the 1h trend ----------
function g2(c: K[], tfMs: number) {
  const i = c.length - 1;
  if (i < 60) return null;
  let day = -1, pv = 0, vv = 0, vwap = c[i].c;
  for (const x of c) { const d = Math.floor(x.t / DAY); if (d !== day) { day = d; pv = 0; vv = 0; } const tp = (x.h + x.l + x.c) / 3; pv += tp * x.v; vv += x.v; vwap = vv ? pv / vv : x.c; }
  const h1 = aggregate(c, tfMs, H).filter(x => x.t + H <= c[i].t + tfMs);
  const j = h1.length - 1;
  if (j < 55) return null;
  const e = ema(h1.map(x => x.c), 50), slope = (e[j] - e[j - 5]) / e[j];
  const k = c[i], a = atr(c)[i];
  const d = Math.max(vwap * 0.007, a * 1.5);
  if (slope > 0.002 && k.c > e[j] && k.l > vwap && k.l - vwap < 0.5 * a) return { side: "LONG" as Side, entry: vwap, stop: vwap - d, tp: vwap + 2 * d, ctx: { slope, atr: a } };
  if (slope < -0.002 && k.c < e[j] && k.h < vwap && vwap - k.h < 0.5 * a) return { side: "SHORT" as Side, entry: vwap, stop: vwap + d, tp: vwap - 2 * d, ctx: { slope, atr: a } };
  return null;
}

type FastRow = { id: string; rule: FastRule; symbol: string; side: Side; entry: string; stop: string; take_profit: string; signal_at: string; status: string };

async function fastSettle(row: FastRow, now: number) {
  const { tf, ms } = FAST[row.rule];
  const signalAt = Date.parse(row.signal_at), long = row.side === "LONG", dir = long ? 1 : -1;
  const entry = Number(row.entry), stop = Number(row.stop), tp = Number(row.take_profit), risk = Math.abs(entry - stop);
  const bars = (await klines(row.symbol, tf, 60, now, signalAt, signalAt + 59 * ms)).filter(k => k.t >= signalAt); // bars after the signal bar's close
  let filled = -1;
  for (let j = 0; j < bars.length && j < 3; j++) if (bars[j].l <= entry && entry <= bars[j].h) { filled = j; break; }
  if (filled < 0) {
    if (bars.length >= 3) return patch(row.id, { status: "EXPIRED", closed_at: iso(bars[2].t + ms), checked_until: iso(bars[2].t + ms) });
    return;
  }
  let status: "WIN" | "LOSS" | "TIMEOUT" | null = null, exit = 0, k = filled;
  for (; k < bars.length; k++) {
    const b = bars[k];
    if (long ? b.l <= stop : b.h >= stop) { status = "LOSS"; exit = stop; break; }
    if (k > filled && (long ? b.h >= tp : b.l <= tp)) { status = "WIN"; exit = tp; break; }
    if (k - filled >= 36) { status = "TIMEOUT"; exit = b.c; break; }
  }
  const filledAt = bars[filled].t;
  if (!status) return row.status === "OPEN" ? undefined : patch(row.id, { status: "OPEN", filled_at: iso(filledAt) });
  const closedAt = bars[k].t + ms;
  const fee = MAKER * entry + (status === "WIN" ? MAKER * exit : (TAKER + (status === "LOSS" ? SLIP : 0)) * exit);
  const fund = await fundingCost(row.symbol, row.side, entry, filledAt, closedAt);
  return patch(row.id, { status, filled_at: iso(filledAt), closed_at: iso(closedAt), exit_price: exit, exit_reason: status.toLowerCase(),
    result_r: Number((((exit - entry) * dir) / risk).toFixed(4)), fee_r: Number((fee / risk).toFixed(4)), funding_r: Number((fund / risk).toFixed(4)) });
}

async function fastScan(rule: FastRule, now: number, busy: Set<string>) {
  const { tf, ms } = FAST[rule];
  const barClose = Math.floor(now / ms) * ms;
  if (now - barClose >= 5 * MIN) return 0; // only right after this timeframe's bar closed
  const inserts: Record<string, unknown>[] = [];
  await inBatches(FAST_UNIVERSE.filter(s => !busy.has(`${rule}:${s}`)), 6, async symbol => {
    // 5m needs two pages so the 1h EMA50 is warmed up like in the research history
    let c = await klines(symbol, tf, 1000, now);
    if (rule === "SC5" && c.length) {
      const older = await klines(symbol, tf, 1000, now, undefined, c[0].t - 1);
      c = [...older.filter(k => k.t < c[0].t), ...c];
    }
    if (!c.length || c.at(-1)!.t + ms !== barClose) return;
    const o = g2(c, ms);
    if (!o) return;
    inserts.push({ rule, timeframe: `${tf}m`, symbol, side: o.side, entry: o.entry, stop: o.stop, take_profit: o.tp,
      signal_at: iso(barClose), context: o.ctx });
  });
  if (inserts.length) await rest("ha_shadow_signals?on_conflict=rule,symbol,signal_at", {
    method: "POST", body: JSON.stringify(inserts), headers: { Prefer: "resolution=ignore-duplicates,return=minimal" } });
  return inserts.length;
}

// ---------- runs ----------
async function slow(now: number) {
  const cols = "id,symbol,side,entry,stop,signal_at,status,filled_at,stop_current,extreme,checked_until,context";
  const active = await select<SwingRow[]>(`ha_shadow_signals?select=${cols}&rule=eq.SW4&status=in.(PENDING,OPEN)&limit=200`);
  await inBatches(active, 5, r => swingSettle(r, now).then(() => undefined));
  const still = await select<SwingRow[]>(`ha_shadow_signals?select=${cols}&rule=eq.SW4&status=in.(PENDING,OPEN)&limit=200`);
  const g = await select<SwingRow[]>(`ha_shadow_signals?select=${cols}&rule=eq.GD4&status=in.(PENDING,OPEN)&limit=5`);
  await inBatches(g, 2, r => goldSettle(r, now).then(() => undefined));
  const gStill = await select<SwingRow[]>(`ha_shadow_signals?select=${cols}&rule=eq.GD4&status=in.(PENDING,OPEN)&limit=5`);
  const gold = await goldScan(now, gStill).catch(e => { console.error(String(e)); return 0; });
  return { settled: active.length + g.length, inserted: await swingScan(now, still), gold };
}
async function fast(now: number) {
  const cols = "id,rule,symbol,side,entry,stop,take_profit,signal_at,status";
  const active = await select<FastRow[]>(`ha_shadow_signals?select=${cols}&rule=in.(SC5,IN15)&status=in.(PENDING,OPEN)&limit=200`);
  await inBatches(active, 6, r => fastSettle(r, now).then(() => undefined));
  const still = await select<{ rule: string; symbol: string }[]>(`ha_shadow_signals?select=rule,symbol&rule=in.(SC5,IN15)&status=in.(PENDING,OPEN)&limit=200`);
  const busy = new Set(still.map(r => `${r.rule}:${r.symbol}`));
  const sc5 = await fastScan("SC5", now, busy), in15 = await fastScan("IN15", now, busy);
  return { settled: active.length, inserted: { SC5: sc5, IN15: in15 } };
}

Deno.serve(async (req) => {
  const secret = req.headers.get("x-cron-secret") ?? "";
  if (secret.length < 32) return Response.json({ ok: false }, { status: 401 });
  const ok = await rest("rpc/ha_verify_cron_secret", { method: "POST", body: JSON.stringify({ p_secret: secret }), headers: { Prefer: "" } }).then(r => r.json()).catch(() => false);
  if (ok !== true) return Response.json({ ok: false }, { status: 401 });
  const body = await req.json().catch(() => ({})) as { mode?: string };
  const now = Date.now();
  try { return Response.json({ ok: true, mode: body.mode === "fast" ? "fast" : "slow", ...(body.mode === "fast" ? await fast(now) : await slow(now)) }); }
  catch (e) { return Response.json({ ok: false, error: String(e).slice(0, 300) }, { status: 500 }); }
});
