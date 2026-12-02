// Supabase Edge Function `shadow-scan` (verify_jwt = false, called hourly by pg_cron
// with x-cron-secret). Forward-tests candidate rules on live data WITHOUT showing
// them to customers: rows go to public.ha_shadow_signals (service role only).
//
// Rules are copied 1:1 from scripts/research-signals.ts (round 2 D2, round 4 F1):
//  F1  1h: funding z-score (vs previous 90 settlements) >= 2 and the 1h close
//      crosses below its EMA20 -> SHORT (mirror for z <= -2). Stop 1.5 x ATR14(4h), TP 2R.
//      Entry window 3h, max hold 48h.
//  D2  daily (00:00 UTC): close above the prior 20-day high, above EMA200, BTC above
//      its daily EMA50 -> LONG (mirror). Stop 2 x ATR14(1d), TP 2R. Entry window 1 day,
//      max hold 20 days.
// Max one open trade per symbol per rule and two per side per rule.
// Costs: taker 0.055% entry/stop/timeout (+0.02% slippage on stops), maker 0.02%
// take-profit, and every funding settlement while the trade is open.

declare const Deno: { env: { get(name: string): string | undefined }; serve(h: (req: Request) => Response | Promise<Response>): void };

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const BYBIT = "https://api.bybit.id";
const SYMBOLS = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "BNBUSDT", "DOGEUSDT", "ADAUSDT", "AVAXUSDT", "LINKUSDT", "SUIUSDT", "LTCUSDT", "DOTUSDT"];
const H = 3_600_000, DAY = 86_400_000;
const TAKER = 0.00055, MAKER = 0.0002, SLIP = 0.0002;
type Side = "LONG" | "SHORT";
type K = { t: number; o: number; h: number; l: number; c: number };
type Rule = "F1" | "D2";
const RULES: Record<Rule, { entryMs: number; holdMs: number; resolveInterval: string; resolveMs: number }> = {
  F1: { entryMs: 3 * H, holdMs: 48 * H, resolveInterval: "15", resolveMs: 15 * 60_000 },
  D2: { entryMs: DAY, holdMs: 20 * DAY, resolveInterval: "60", resolveMs: H },
};

// ---------- IO ----------
async function rest(path: string, init: RequestInit = {}) {
  const headers: Record<string, string> = { apikey: SERVICE_KEY, "Content-Type": "application/json", Prefer: "return=minimal" };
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
/** Closed candles only, oldest first. */
async function klines(symbol: string, interval: string, limit: number, now: number, start?: number): Promise<K[]> {
  const ms = interval === "D" ? DAY : Number(interval) * 60_000;
  const q = `/v5/market/kline?category=linear&symbol=${symbol}&interval=${interval}&limit=${limit}${start ? `&start=${start}` : ""}`;
  const rows = (await bybit(q)) as string[][];
  return rows.map(r => ({ t: +r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4] }))
    .filter(k => k.t + ms <= now).sort((a, b) => a.t - b.t);
}
async function funding(symbol: string): Promise<{ t: number; r: number }[]> {
  const rows = (await bybit(`/v5/market/funding/history?category=linear&symbol=${symbol}&limit=200`)) as { fundingRate: string; fundingRateTimestamp: string }[];
  return rows.map(x => ({ t: +x.fundingRateTimestamp, r: +x.fundingRate })).sort((a, b) => a.t - b.t);
}

// ---------- indicators (same formulas as the research harness) ----------
const ema = (v: number[], p: number) => { const k = 2 / (p + 1), o: number[] = []; v.forEach((x, i) => o.push(i ? x * k + o[i - 1] * (1 - k) : x)); return o; };
function atr(c: K[], p = 14) {
  const o: number[] = [];
  c.forEach((x, i) => {
    const tr = i ? Math.max(x.h - x.l, Math.abs(x.h - c[i - 1].c), Math.abs(x.l - c[i - 1].c)) : x.h - x.l;
    o.push(i < p ? (i ? (o[i - 1] * i + tr) / (i + 1) : tr) : (o[i - 1] * (p - 1) + tr) / p);
  });
  return o;
}
function fundingZ(f: { r: number }[]) {
  const i = f.length - 1; if (i < 90) return NaN;
  const w = f.slice(i - 90, i).map(x => x.r), m = w.reduce((a, b) => a + b, 0) / 90;
  const sd = Math.sqrt(w.reduce((a, b) => a + (b - m) ** 2, 0) / 90);
  return sd > 0 ? (f[i].r - m) / sd : 0;
}
const bracket = (side: Side, entry: number, dist: number, tpR: number) =>
  side === "LONG" ? { side, entry, stop: entry - dist, take_profit: entry + tpR * dist } : { side, entry, stop: entry + dist, take_profit: entry - tpR * dist };

// ---------- rules ----------
async function f1(symbol: string, now: number) {
  const [h1, h4, f] = await Promise.all([klines(symbol, "60", 220, now), klines(symbol, "240", 60, now), funding(symbol)]);
  const settled = f.filter(x => x.t <= now);
  if (h1.length < 50 || h4.length < 20 || settled.length < 91) return null;
  const z = fundingZ(settled), e = ema(h1.map(k => k.c), 20), i = h1.length - 1, a4 = atr(h4).at(-1)!;
  const close = h1[i].c, prev = h1[i - 1].c;
  const signalAt = h1[i].t + H;
  if (now - signalAt > H) return null; // only act on the candle that just closed
  const ctx = { funding: settled.at(-1)!.r, z: Number(z.toFixed(2)) };
  if (z >= 2 && prev >= e[i - 1] && close < e[i]) return { ...bracket("SHORT", close, 1.5 * a4, 2), signal_at: signalAt, ctx };
  if (z <= -2 && prev <= e[i - 1] && close > e[i]) return { ...bracket("LONG", close, 1.5 * a4, 2), signal_at: signalAt, ctx };
  return null;
}
async function d2(symbol: string, now: number, btcRegime: Side | null) {
  const d = await klines(symbol, "D", 260, now);
  if (d.length < 210 || !btcRegime) return null;
  const i = d.length - 1, signalAt = d[i].t + DAY;
  if (now - signalAt > H) return null; // only right after the daily close
  const prior = d.slice(i - 20, i), hh = Math.max(...prior.map(k => k.h)), ll = Math.min(...prior.map(k => k.l));
  const e200 = ema(d.map(k => k.c), 200)[i], a = atr(d)[i], close = d[i].c;
  if (close > hh && close > e200 && btcRegime === "LONG") return { ...bracket("LONG", close, 2 * a, 2), signal_at: signalAt, ctx: { hh, e200 } };
  if (close < ll && close < e200 && btcRegime === "SHORT") return { ...bracket("SHORT", close, 2 * a, 2), signal_at: signalAt, ctx: { ll, e200 } };
  return null;
}

// ---------- lifecycle (conservative, same as resolveSignal) ----------
type Row = { id: string; rule: Rule; symbol: string; side: Side; entry: string; stop: string; take_profit: string; signal_at: string; status: string };
async function resolve(row: Row, now: number) {
  const spec = RULES[row.rule];
  const signalAt = Date.parse(row.signal_at), entry = +row.entry, stop = +row.stop, tp = +row.take_profit;
  const long = row.side === "LONG";
  const candles = await klines(row.symbol, spec.resolveInterval, 1000, now, signalAt);
  let filledAt: number | null = null;
  const done = (status: string, exit: number | null, closedAt: number | null) => ({ status, filledAt, exit, closedAt });
  for (const c of candles) {
    if (c.t < signalAt) continue;
    const sHit = long ? c.l <= stop : c.h >= stop, tHit = long ? c.h >= tp : c.l <= tp;
    if (filledAt === null) {
      if (c.t >= signalAt + spec.entryMs) return done("EXPIRED", null, signalAt + spec.entryMs);
      if (c.l <= entry && entry <= c.h) { filledAt = c.t; if (sHit) return done("LOSS", stop, c.t); }
      continue;
    }
    if (filledAt + spec.holdMs <= c.t) return done("TIMEOUT", c.c, c.t);
    if (sHit) return done("LOSS", stop, c.t);
    if (tHit) return done("WIN", tp, c.t);
  }
  if (filledAt !== null) return done("OPEN", null, null);
  if (now >= signalAt + spec.entryMs) return done("EXPIRED", null, signalAt + spec.entryMs);
  return done("PENDING", null, null);
}

async function settle(rows: Row[], now: number) {
  let changed = 0;
  for (const row of rows) {
    try {
      const r = await resolve(row, now);
      if (r.status === row.status && r.status === "PENDING") continue;
      const patch: Record<string, unknown> = { status: r.status, filled_at: r.filledAt ? new Date(r.filledAt).toISOString() : null };
      if (["WIN", "LOSS", "TIMEOUT"].includes(r.status) && r.exit !== null && r.filledAt !== null && r.closedAt !== null) {
        const entry = +row.entry, risk = Math.abs(entry - +row.stop), dir = row.side === "LONG" ? 1 : -1;
        const fee = TAKER * entry + (r.status === "WIN" ? MAKER : TAKER + (r.status === "LOSS" ? SLIP : 0)) * r.exit;
        const fr = (await funding(row.symbol)).filter(x => x.t > r.filledAt! && x.t <= r.closedAt!);
        const fundingCost = fr.reduce((s, x) => s + dir * x.r * entry, 0);
        Object.assign(patch, {
          closed_at: new Date(r.closedAt).toISOString(), exit_price: r.exit,
          result_r: Number((((r.exit - entry) * dir) / risk).toFixed(4)),
          fee_r: Number((fee / risk).toFixed(4)), funding_r: Number((fundingCost / risk).toFixed(4)),
        });
      } else if (r.status === "EXPIRED") {
        patch.closed_at = r.closedAt ? new Date(r.closedAt).toISOString() : null;
      }
      await rest(`ha_shadow_signals?id=eq.${row.id}`, { method: "PATCH", body: JSON.stringify(patch) });
      changed++;
    } catch (e) { console.error("settle", row.id, String(e)); }
  }
  return changed;
}

async function run(now: number) {
  const active = await (await rest("ha_shadow_signals?select=id,rule,symbol,side,entry,stop,take_profit,signal_at,status&status=in.(PENDING,OPEN)&limit=200",
    { headers: { Prefer: "" } })).json() as Row[];
  const changed = await settle(active, now);
  const stillOpen = await (await rest("ha_shadow_signals?select=rule,symbol,side&status=in.(PENDING,OPEN)&limit=200", { headers: { Prefer: "" } })).json() as { rule: Rule; symbol: string; side: Side }[];

  const daily = now % DAY < H; // first run after 00:00 UTC
  let btcRegime: Side | null = null;
  if (daily) {
    const b = await klines("BTCUSDT", "D", 120, now);
    const e50 = ema(b.map(k => k.c), 50).at(-1)!, c = b.at(-1)!.c;
    btcRegime = c > e50 ? "LONG" : c < e50 ? "SHORT" : null;
  }
  const inserts: Record<string, unknown>[] = [];
  const count = (rule: Rule, side: Side) => stillOpen.filter(x => x.rule === rule && x.side === side).length + inserts.filter(x => x.rule === rule && x.side === side).length;
  for (const symbol of SYMBOLS) {
    for (const rule of (daily ? ["F1", "D2"] : ["F1"]) as Rule[]) {
      if (stillOpen.some(x => x.rule === rule && x.symbol === symbol)) continue;
      try {
        const c = rule === "F1" ? await f1(symbol, now) : await d2(symbol, now, btcRegime);
        if (!c || count(rule, c.side) >= 2) continue;
        inserts.push({ rule, symbol, side: c.side, entry: c.entry, stop: c.stop, take_profit: c.take_profit,
          signal_at: new Date(c.signal_at).toISOString(), context: c.ctx });
      } catch (e) { console.error("scan", rule, symbol, String(e)); }
    }
  }
  if (inserts.length) await rest("ha_shadow_signals?on_conflict=rule,symbol,signal_at", {
    method: "POST", body: JSON.stringify(inserts), headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
  });
  return { checked: active.length, changed, inserted: inserts.length, daily };
}

Deno.serve(async (req) => {
  const secret = req.headers.get("x-cron-secret") ?? "";
  if (secret.length < 32) return Response.json({ ok: false }, { status: 401 });
  const ok = await (await rest("rpc/ha_verify_cron_secret", { method: "POST", body: JSON.stringify({ p_secret: secret }), headers: { Prefer: "" } })).json().catch(() => false);
  if (ok !== true) return Response.json({ ok: false }, { status: 401 });
  try { return Response.json({ ok: true, ...(await run(Date.now())) }); }
  catch (e) { return Response.json({ ok: false, error: String(e).slice(0, 300) }, { status: 500 }); }
});
