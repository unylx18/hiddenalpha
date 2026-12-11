// Supabase Edge Function `gold-lab` (verify_jwt = false; pg_cron every 5 minutes with x-cron-secret).
// Experimental XAUUSDT engines for opted-in VIP members (public.ha_gold_lab_signals).
// Rules are the ones measured in scripts/research-gold.mjs, scalp-probe.mjs and gold-probe2.mjs
// (Bybit XAUUSDT, Mar–Dec 2026). One open trade per engine. New entries pause +-30 min around
// high-impact USD/EUR/GBP news. Every close stores gross R (no costs) and net R (broker-style
// XAUUSD costs: 0.005% per side, 0.002% slippage on market fills, 0.005% per 8h held).
// Every signal is also published to public.ha_signals (same id) under a gold-* engine, so it shows in
// the Signals feed, detail page, journey, track record, push and Telegram exactly like crypto.
// There result_r is the before-cost R; Gold Grid R is measured on the stage-1 stop distance (3 steps),
// so a full grid loss is -7/3 R and the feed's position size (for stage 1) stays consistent.
//
//  grid15  M15 pullback signal -> grid: 1u at market, +1u at -1 ATR, +2u at -2 ATR, hard stop -3 ATR,
//          TP at average + 0.25 ATR, max 24h. R = loss of the full grid at the hard stop.
//  ny5     V12 NY session (13-18 UTC weekdays) 5m two-bar rejection with 1h/4h trend, stop
//          max(2.5 ATR5, 0.75 ATR1h), target 1.5R, max 4h.
//  sc15    M15 RSI(2) pullback in the 4h trend, limit 0.2 ATR, stop 1 ATR, target 0.25R, max 12h.
//          RETIRED 10 Dec 2026: negative after broker spread in research and replay. Open trades still settle.
//  sc5     M5 RSI(2) pullback in the 1h trend, limit 0.2 ATR, stop 3 ATR, target 0.25R, max 4h.
//          RETIRED 10 Dec 2026: lost money in the 6-month replay even before costs. Open trades still settle.
//  h4      4h breakout of 20 bars with EMA50/200, stop 2 ATR, BE at +1R, half at +1.5R, trail 3 ATR.
//  d1      20-day momentum beyond 2%, stop 2.5 ATR, BE at +1R, half at +1.5R, trail 3 ATR, max 40 days.

declare const Deno: { env: { get(name: string): string | undefined }; serve(h: (req: Request) => Response | Promise<Response>): void };

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const HOSTS = ["https://api.bybit.id", "https://api.bybit.com", "https://api.bytick.com"];
const SYM = "XAUUSDT";
const MIN = 60_000, H = 60 * MIN, DAY = 24 * H;
const FEE = 0.00005, SLIP = 0.00002, FUND_8H = 0.00005;
type Side = "LONG" | "SHORT";
type K = { t: number; o: number; h: number; l: number; c: number };
type Bars = { t: number[]; o: number[]; h: number[]; l: number[]; c: number[]; ms: number; atr: number[]; ema20: number[]; ema50: number[]; ema200: number[]; rsi2: number[] };
type Engine = "grid15" | "ny5" | "sc15" | "sc5" | "h4" | "d1";
/** Engines that no longer publish new signals. */
const RETIRED: readonly Engine[] = ["sc5", "sc15"];
type Row = { id: string; engine: Engine; side: Side; signal_at: string; entry: string; stop: string; target: string | null; levels: number[] | null;
  status: "PENDING" | "OPEN"; filled_at: string | null; state: Record<string, unknown>; checked_until: string | null };

// ---------- IO ----------
async function rest(path: string, init: RequestInit = {}) {
  const headers: Record<string, string> = { apikey: SERVICE_KEY, "Content-Type": "application/json", Prefer: "return=minimal" };
  if (!SERVICE_KEY.startsWith("sb_")) headers.Authorization = `Bearer ${SERVICE_KEY}`;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> ?? {}) } });
  if (!res.ok) throw new Error(`PostgREST ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}
const rpc = async <T>(fn: string, args: Record<string, unknown>) => (await rest(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args), headers: { Prefer: "" } })).json() as Promise<T>;
const patch = (id: string, body: Record<string, unknown>) => rest(`ha_gold_lab_signals?id=eq.${id}`, { method: "PATCH", body: JSON.stringify(body) });

// ---------- publishing into ha_signals ----------
const PUB: Record<Engine, { id: string; tf: string; tfMs: number; off: number }> = {
  grid15: { id: "gold-grid", tf: "15m", tfMs: 15 * 60_000, off: 0 },
  sc15: { id: "gold-scalp-15m", tf: "15m", tfMs: 15 * 60_000, off: 1000 },
  sc5: { id: "gold-scalp-5m", tf: "5m", tfMs: 5 * 60_000, off: 0 },
  ny5: { id: "gold-ny-5m", tf: "5m", tfMs: 5 * 60_000, off: 1000 },
  h4: { id: "gold-swing-4h", tf: "4h", tfMs: 4 * 3_600_000, off: 0 },
  d1: { id: "gold-trend-d1", tf: "1d", tfMs: 86_400_000, off: 0 },
};
const pubWrite = (engine: Engine, path: string, method: string, body: unknown) =>
  rest(path, { method, body: JSON.stringify(body), headers: { "x-engine": PUB[engine].id } });
const leverageFor = (entry: number, stop: number) => Math.min(50, Math.max(1, Math.ceil(1 / ((Math.abs(entry - stop) / entry) * 100))));

let host = 0;
async function bybit(path: string): Promise<string[][]> {
  let last: unknown;
  for (let a = 0; a < HOSTS.length * 2; a++) {
    const h = HOSTS[(host + a) % HOSTS.length];
    try {
      const r = await fetch(h + path, { signal: AbortSignal.timeout(10_000) });
      const j = await r.json() as { retCode: number; retMsg: string; result: { list?: string[][] } };
      if (j.retCode !== 0) throw new Error(j.retMsg);
      host = (host + a) % HOSTS.length;
      return j.result.list ?? [];
    } catch (e) { last = e; }
  }
  throw last;
}
const intervalMs = (iv: string) => iv === "D" ? DAY : Number(iv) * MIN;
async function klines(iv: string, now: number, limit = 1000, start?: number): Promise<K[]> {
  const ms = intervalMs(iv);
  const range = start ? `&start=${start}&end=${start + (limit - 1) * ms}` : "";
  const rows = await bybit(`/v5/market/kline?category=linear&symbol=${SYM}&interval=${iv}&limit=${limit}${range}`);
  return rows.map(r => ({ t: +r[0], o: +r[1], h: +r[2], l: +r[3], c: +r[4] })).filter(k => k.t + ms <= now).sort((a, b) => a.t - b.t);
}

// ---------- indicators (same formulas as research-gold.mjs) ----------
function ema(v: number[], p: number) { const k = 2 / (p + 1), o: number[] = []; v.forEach((x, i) => o.push(i ? x * k + o[i - 1] * (1 - k) : x)); return o; }
function atr(b: K[], p = 14) { const o: number[] = []; b.forEach((x, i) => { const tr = i ? Math.max(x.h - x.l, Math.abs(x.h - b[i - 1].c), Math.abs(x.l - b[i - 1].c)) : x.h - x.l; o.push(i < p ? (i ? (o[i - 1] * i + tr) / (i + 1) : tr) : (o[i - 1] * (p - 1) + tr) / p); }); return o; }
function rsi(v: number[], p: number) { const o = new Array(v.length).fill(50); let g = 0, l = 0; for (let i = 1; i < v.length; i++) { const d = v[i] - v[i - 1], up = Math.max(d, 0), dn = Math.max(-d, 0); if (i <= p) { g += up / p; l += dn / p; } else { g = (g * (p - 1) + up) / p; l = (l * (p - 1) + dn) / p; } o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); } return o; }
function bars(k: K[], ms: number): Bars {
  const c = k.map(x => x.c);
  return { t: k.map(x => x.t), o: k.map(x => x.o), h: k.map(x => x.h), l: k.map(x => x.l), c, ms, atr: atr(k), ema20: ema(c, 20), ema50: ema(c, 50), ema200: ema(c, 200), rsi2: rsi(c, 2) };
}
/** Index of the last bar that has closed by time t. */
const lastClosed = (b: Bars, t: number) => { let r = -1; for (let i = 0; i < b.t.length; i++) if (b.t[i] + b.ms <= t) r = i; else break; return r; };
const iso = (t: number) => new Date(t).toISOString();
const round = (v: number) => Number(v.toFixed(2));

// ---------- signals ----------
type Sig = { side: Side; entry: number; stop: number; target: number | null; levels?: number[]; state: Record<string, unknown> };
function pullback(b: Bars, hb: Bars, o: { rsiLo: number; k: number; stopAtr: number; tR: number; valid: number; maxBars: number }): Sig | null {
  const i = b.t.length - 1; if (i < 210) return null;
  const hi = lastClosed(hb, b.t[i] + b.ms); if (hi < 210) return null;
  const up = hb.ema50[hi] > hb.ema200[hi] && hb.c[hi] > hb.ema50[hi], dn = hb.ema50[hi] < hb.ema200[hi] && hb.c[hi] < hb.ema50[hi];
  const a = b.atr[i];
  let dir = 0;
  if (up && b.rsi2[i] < o.rsiLo && b.c[i] > b.ema200[i]) dir = 1;
  else if (dn && b.rsi2[i] > 100 - o.rsiLo && b.c[i] < b.ema200[i]) dir = -1;
  if (!dir) return null;
  const entry = b.c[i] - dir * o.k * a, risk = o.stopAtr * a;
  return { side: dir > 0 ? "LONG" : "SHORT", entry, stop: entry - dir * risk, target: entry + dir * o.tR * risk,
    state: { kind: "target", limit: o.k > 0, validUntil: b.t[i] + b.ms + o.valid * b.ms, maxMs: o.maxBars * b.ms, risk } };
}
const trendUp = (b: Bars, i: number) => b.c[i] > b.ema20[i] && b.ema20[i] > b.ema50[i] && b.ema20[i] > b.ema20[i - 3];
const trendDn = (b: Bars, i: number) => b.c[i] < b.ema20[i] && b.ema20[i] < b.ema50[i] && b.ema20[i] < b.ema20[i - 3];
function ny5(b: Bars, h1: Bars, h4: Bars): Sig | null {
  const i = b.t.length - 1; if (i < 60) return null;
  const at = b.t[i] + b.ms, m = (at % DAY) / MIN, d = new Date(b.t[i]).getUTCDay();
  if (m < 780 || m >= 1080 || d === 0 || d === 6) return null;
  const j = lastClosed(h1, at), k = lastClosed(h4, at); if (j < 60 || k < 60) return null;
  const body = (b.c[i] - b.o[i]) / b.atr[i];
  const L = trendUp(h4, k) && trendUp(h1, j) && b.c[i - 1] < b.ema20[i - 1] && b.c[i] > b.ema20[i] && b.c[i] > b.h[i - 1] && body > 0.35;
  const S = trendDn(h4, k) && trendDn(h1, j) && b.c[i - 1] > b.ema20[i - 1] && b.c[i] < b.ema20[i] && b.c[i] < b.l[i - 1] && body < -0.35;
  if (L === S) return null;
  const dir = L ? 1 : -1, risk = Math.max(2.5 * b.atr[i], 0.75 * h1.atr[j]);
  return { side: L ? "LONG" : "SHORT", entry: b.c[i], stop: b.c[i] - dir * risk, target: b.c[i] + dir * 1.5 * risk, state: { kind: "target", limit: false, maxMs: 48 * b.ms, risk } };
}
function grid15(b: Bars, h4: Bars): Sig | null {
  const s = pullback(b, h4, { rsiLo: 10, k: 0, stopAtr: 1, tR: 1, valid: 1, maxBars: 1 });
  if (!s) return null;
  const dir = s.side === "LONG" ? 1 : -1, step = b.atr[b.t.length - 1], e0 = b.c[b.t.length - 1];
  const levels = [e0, e0 - dir * step, e0 - 2 * dir * step];
  return { side: s.side, entry: e0, stop: e0 - 3 * dir * step, target: e0 + dir * 0.25 * step, levels,
    state: { kind: "grid", step, units: [1, 1, 2], filled: 0, cost: 0, n: 0, maxMs: DAY, risk: 7 * step } };
}
function donchianH4(b: Bars): Sig | null {
  const i = b.t.length - 1; if (i < 210) return null;
  let hh = -Infinity, ll = Infinity; for (let j = i - 20; j < i; j++) { hh = Math.max(hh, b.h[j]); ll = Math.min(ll, b.l[j]); }
  const dir = b.c[i] >= hh && b.ema50[i] > b.ema200[i] ? 1 : b.c[i] <= ll && b.ema50[i] < b.ema200[i] ? -1 : 0;
  if (!dir) return null;
  const risk = 2 * b.atr[i];
  return { side: dir > 0 ? "LONG" : "SHORT", entry: b.c[i], stop: b.c[i] - dir * risk, target: null, state: { kind: "trail", trailAtr: 3, maxMs: 120 * b.ms, risk, tf: "240" } };
}
function momD1(b: Bars): Sig | null {
  const i = b.t.length - 1; if (i < 21) return null;
  const r = b.c[i] / b.c[i - 20] - 1, dir = r > 0.02 ? 1 : r < -0.02 ? -1 : 0;
  if (!dir) return null;
  const risk = 2.5 * b.atr[i];
  return { side: dir > 0 ? "LONG" : "SHORT", entry: b.c[i], stop: b.c[i] - dir * risk, target: null, state: { kind: "trail", trailAtr: 3, maxMs: 40 * b.ms, risk, tf: "D" } };
}

// ---------- lifecycle events for the member page ----------
type GridFill = { stage: number; at: number; price: number; units: number; avg: number; tp: number };
/** Planned grid levels (shifted to the actual fill) and each stage fill, in order. */
function gridEvents(row: Row, st: Record<string, any>) {
  const shift = Number(st.shift ?? 0), lv = row.levels ?? [], u = (st.units ?? [1, 1, 2]) as number[];
  const plan = lv.map((p: number, i: number) => ({ type: "grid_level", stage: i + 1, price: round(p + shift), units: u[i] }));
  const fills = ((st.fills ?? []) as GridFill[]).map(f => ({ type: "grid_fill", stage: f.stage, at: iso(f.at), price: round(f.price), units: f.units, avg: round(f.avg), tp: round(f.tp) }));
  return [...plan, ...fills];
}

// ---------- settlement on 1m bars ----------
type Close = { exit: number; at: number; reason: string; grossR: number; netR: number; status: "WIN" | "LOSS" };
type Patch = Record<string, unknown>;
function settle(row: Row, m1: K[], tfAtr: Map<string, Bars>): { gold: Patch; pub: Patch } | null {
  const st = { ...row.state } as Record<string, any>, dir = row.side === "LONG" ? 1 : -1, signalAt = Date.parse(row.signal_at);
  let from = row.checked_until ? Date.parse(row.checked_until) : signalAt;
  let entry = Number(row.entry), stop = Number(row.stop), filledAt = row.filled_at ? Date.parse(row.filled_at) : null;
  const target = row.target == null ? null : Number(row.target), risk = Number(st.risk);
  const grid = st.kind === "grid", scale = grid ? 7 / 3 : 1;
  const phase = () => st.partial != null ? "trailing" : st.be ? "breakeven" : "initial";
  const pubStop = () => grid ? round(Number(row.stop) + Number(st.shift ?? 0)) : round(Number(row.stop) + Number(st.shift0 ?? 0));
  // Lifecycle shown to members: TP1 time, and for the grid each stage as it fills (with the new average and target).
  const lifecycle = () => ({
    partial_at: st.partialAt ? iso(st.partialAt) : null,
    events: grid ? gridEvents(row, st) : [],
  });
  const finish = (c: Omit<Close, "status">, avg = entry) => {
    const status = c.grossR > 0 ? "WIN" : "LOSS";
    const reasons = [...((st.pubReasons as string[] | undefined) ?? []), `Hasil setelah spread broker XAUUSD: ${(c.netR * scale).toFixed(2)}R`];
    return {
      gold: { status, closed_at: iso(c.at), exit_price: round(c.exit), exit_reason: c.reason, gross_r: Number(c.grossR.toFixed(4)), net_r: Number(c.netR.toFixed(4)),
        entry: round(entry), filled_at: filledAt ? iso(filledAt) : null, state: st, checked_until: iso(c.at) },
      pub: { status: c.reason === "time" ? "TIMEOUT" : status, closed_at: iso(c.at), exit_price: round(c.exit), exit_reason: c.reason,
        result_r: Number((c.grossR * scale).toFixed(4)), result_pct: Number((dir * (c.exit - avg) / avg * 100).toFixed(4)),
        entry: round(entry), stop: pubStop(), filled_at: filledAt ? iso(filledAt) : null, current_stop: round(grid ? pubStop() : stop), stop_phase: phase(),
        partial_price: st.partial != null ? round(st.partial) : null, partial_fraction: st.partial != null ? 0.5 : null, reached_1r: Boolean(st.be),
        last_checked_at: iso(c.at), reasons, ...lifecycle() },
    };
  };
  const costR = (exitPx: number, market: boolean, held: number) =>
    (entry * (FEE + (st.limit ? 0 : SLIP)) + exitPx * (FEE + (market ? SLIP : 0)) + entry * FUND_8H * Math.floor(held / (8 * H))) / risk;

  for (const k of m1) {
    if (k.t < from) continue;
    const t = k.t + MIN;
    if (filledAt === null) {
      if (st.kind === "target" && st.limit) {
        if (t > st.validUntil) return { gold: { status: "EXPIRED", closed_at: iso(t), exit_reason: "not-filled", checked_until: iso(t) },
          pub: { status: "EXPIRED", closed_at: iso(st.validUntil), cancel_reason: "EXPIRED", last_checked_at: iso(t) } };
        const tick = entry * 1e-5;
        if (!(dir > 0 ? k.l < entry - tick : k.h > entry + tick)) { from = t; continue; }
        filledAt = k.t;
      } else {
        // market entry at the next minute's open; levels keep their published distances
        entry = k.o; filledAt = k.t; const shift = entry - Number(row.entry);
        if (st.kind === "grid") { st.shift = shift; st.cost = entry; st.n = 1; st.filled = 1; st.fills = [{ stage: 1, at: k.t, price: entry, units: 1, avg: entry, tp: entry + dir * 0.25 * st.step }]; }
        else { stop += shift; st.shift0 = shift; if (target !== null) st.target = target + shift; }
      }
    }
    const held = t - filledAt;
    if (st.kind === "grid") {
      const lv = row.levels!, u = st.units as number[];
      const shift = Number(st.shift ?? 0);
      while (st.filled < 3 && (dir > 0 ? k.l <= lv[st.filled] + shift : k.h >= lv[st.filled] + shift)) {
        const px = lv[st.filled] + shift;
        st.cost += px * u[st.filled]; st.n += u[st.filled]; st.filled++;
        const avgNow = st.cost / st.n;
        (st.fills ??= []).push({ stage: st.filled, at: t, price: px, units: u[st.filled - 1], avg: avgNow, tp: avgNow + dir * 0.25 * st.step });
      }
      const avg = st.cost / st.n, hardStop = lv[0] + shift - 3 * dir * st.step, tp = avg + dir * 0.25 * st.step;
      let ex: number | null = null, reason = "";
      if (dir > 0 ? k.l <= hardStop : k.h >= hardStop) { ex = dir > 0 ? Math.min(k.o, hardStop) : Math.max(k.o, hardStop); reason = "stop"; }
      else if (dir > 0 ? k.h >= tp : k.l <= tp) { ex = tp; reason = "target"; }
      else if (held >= st.maxMs) { ex = k.c; reason = "time"; }
      if (ex !== null) {
        const gross = dir * (ex - avg) * st.n / risk;
        const cost = (st.cost * FEE + ex * st.n * (FEE + (reason === "target" ? 0 : SLIP)) + entry * SLIP + st.cost * FUND_8H * Math.floor(held / (8 * H))) / risk;
        return finish({ exit: ex, at: t, reason, grossR: gross, netR: gross - cost }, avg);
      }
      st.tp = tp;
    } else {
      const tgt = st.target ?? target;
      if (dir > 0 ? k.l <= stop : k.h >= stop) {
        const ex = dir > 0 ? Math.min(k.o, stop) : Math.max(k.o, stop), half = st.partial != null ? 0.5 : 0;
        const gross = (half * dir * ((st.partial ?? entry) - entry) + (1 - half) * dir * (ex - entry)) / risk;
        return finish({ exit: ex, at: t, reason: st.be ? "trail" : "stop", grossR: gross, netR: gross - costR(ex, true, held) });
      }
      if (tgt != null && (dir > 0 ? k.h >= tgt : k.l <= tgt)) {
        const gross = dir * (tgt - entry) / risk;
        return finish({ exit: tgt, at: t, reason: "target", grossR: gross, netR: gross - costR(tgt, false, held) });
      }
      if (st.kind === "trail") {
        st.ext = dir > 0 ? Math.max(st.ext ?? entry, k.h) : Math.min(st.ext ?? entry, k.l);
        const fav = dir * (st.ext - entry) / risk;
        if (!st.be && fav >= 1) { st.be = true; stop = dir > 0 ? Math.max(stop, entry) : Math.min(stop, entry); }
        if (st.partial == null && fav >= 1.5) { st.partial = entry + dir * 1.5 * risk; st.partialAt = t; }
        const tb = tfAtr.get(st.tf); const bi = tb ? lastClosed(tb, t) : -1; const a = bi >= 0 ? tb!.atr[bi] : risk / 2;
        if (st.be) { const ts = st.ext - dir * st.trailAtr * a; stop = dir > 0 ? Math.max(stop, ts) : Math.min(stop, ts); }
      }
      if (held >= st.maxMs) {
        const half = st.partial != null ? 0.5 : 0, gross = (half * dir * ((st.partial ?? entry) - entry) + (1 - half) * dir * (k.c - entry)) / risk;
        return finish({ exit: k.c, at: t, reason: "time", grossR: gross, netR: gross - costR(k.c, true, held) });
      }
    }
    from = t;
  }
  if (filledAt === null) return from > (row.checked_until ? Date.parse(row.checked_until) : 0) ? { gold: { checked_until: iso(from) }, pub: { last_checked_at: iso(from) } } : null;
  const tgt = grid ? st.tp : (st.target ?? target);
  return {
    gold: { status: "OPEN", entry: round(entry), stop: round(stop), filled_at: iso(filledAt), state: st, checked_until: iso(from) },
    pub: { status: "OPEN", entry: round(entry), stop: pubStop(), filled_at: iso(filledAt), current_stop: round(grid ? pubStop() : stop), stop_phase: phase(),
      ...(tgt != null ? { take_profit: round(tgt) } : {}), partial_price: st.partial != null ? round(st.partial) : null,
      partial_fraction: st.partial != null ? 0.5 : null, reached_1r: Boolean(st.be), last_checked_at: iso(from), ...lifecycle() },
  };
}

// ---------- run ----------
async function run(now: number) {
  const open = await (await rest(`ha_gold_lab_signals?select=id,engine,side,signal_at,entry,stop,target,levels,status,filled_at,state,checked_until&status=in.(PENDING,OPEN)&order=signal_at`, { headers: { Prefer: "" } })).json() as Row[];
  const [k5, k15, k60, k240, kD] = await Promise.all([klines("5", now), klines("15", now), klines("60", now), klines("240", now), klines("D", now, 200)]);
  const b5 = bars(k5, 5 * MIN), b15 = bars(k15, 15 * MIN), b60 = bars(k60, H), b240 = bars(k240, 4 * H), bD = bars(kD, DAY);
  const tfAtr = new Map<string, Bars>([["240", b240], ["D", bD]]);

  let settled = 0;
  if (open.length) {
    const since = Math.min(...open.map(r => Date.parse(r.checked_until ?? r.signal_at)));
    const m1: K[] = [];
    for (let s = since; s < now && m1.length < 5000;) {
      const page = await klines("1", now, 1000, s); if (!page.length) break;
      m1.push(...page.filter(k => !m1.length || k.t > m1[m1.length - 1].t)); s = page[page.length - 1].t + MIN;
      if (page.length < 1000) break;
    }
    for (const r of open) {
      const p = settle(r, m1, tfAtr); if (!p) continue;
      await patch(r.id, p.gold);
      await pubWrite(r.engine, `ha_signals?id=eq.${r.id}`, "PATCH", p.pub).catch(e => console.error("pub", String(e)));
      settled++;
    }
  }

  const busy = new Set<Engine>(open.map(r => r.engine));
  for (const e of RETIRED) busy.add(e);
  const fresh = (b: Bars) => b.t.length > 0 && now - (b.t[b.t.length - 1] + b.ms) < 5 * MIN;
  const candidates: [Engine, Bars, () => Sig | null][] = [
    ["grid15", b15, () => grid15(b15, b240)],
    ["sc15", b15, () => pullback(b15, b240, { rsiLo: 10, k: 0.2, stopAtr: 1, tR: 0.25, valid: 3, maxBars: 48 })],
    ["sc5", b5, () => pullback(b5, b60, { rsiLo: 10, k: 0.2, stopAtr: 3, tR: 0.25, valid: 3, maxBars: 48 })],
    ["ny5", b5, () => ny5(b5, b60, b240)],
    ["h4", b240, () => donchianH4(b240)],
    ["d1", bD, () => momD1(bD)],
  ];
  const p2 = (v: number) => v.toFixed(2);
  const why = (engine: Engine, s: Sig): string[] => {
    const st = s.state as Record<string, number>;
    switch (engine) {
      case "grid15": return ["Gold Grid M15: RSI(2) ekstrem searah tren 4 jam, tahap 1 masuk di harga pasar.",
        `Tahap 2 di ${p2(s.levels![1])} (lot sama dengan tahap 1), tahap 3 di ${p2(s.levels![2])} (2× lot tahap 1). Hard stop ${p2(s.stop)} untuk semua tahap.`,
        `Target = harga rata-rata + ${p2(0.25 * st.step)} (0,25 langkah), maksimal 24 jam. Ukuran posisi di tabel untuk tahap 1; kalau 3 tahap terisi lalu hard stop kena, rugi 2,33R.`];
      case "sc15": return ["RSI(2) M15 ekstrem searah tren 4 jam (EMA50/200).", "Entry limit 0,2 ATR, stop 1 ATR, target 0,25R, maksimal 12 jam."];
      case "sc5": return ["RSI(2) M5 ekstrem searah tren 1 jam (EMA50/200).", "Entry limit 0,2 ATR, stop 3 ATR, target 0,25R, maksimal 4 jam."];
      case "ny5": return ["Sesi New York: candle 5 menit kembali menembus EMA20 searah tren 1 jam dan 4 jam.", "Stop 2,5 ATR (min 0,75 ATR 1 jam), target 1,5R, maksimal 4 jam."];
      case "h4": return ["Close 4 jam menembus high/low 20 candle, searah EMA50/200.", "Stop 2 ATR. Breakeven di +1R, 50% di +1,5R, sisanya trailing 3 ATR."];
      case "d1": return ["Momentum 20 hari lebih dari 2%.", "Stop 2,5 ATR. Breakeven di +1R, 50% di +1,5R, sisanya trailing 3 ATR, maksimal 40 hari."];
    }
  };
  const inserts: Record<string, unknown>[] = [];
  const pubs: { engine: Engine; row: Record<string, unknown> }[] = [];
  for (const [engine, b, fn] of candidates) {
    if (busy.has(engine) || !fresh(b)) continue;
    const s = fn(); if (!s) continue;
    const at = b.t[b.t.length - 1] + b.ms;
    if (await rpc<boolean>("ha_gold_lab_news_block", { p_at: iso(at) })) continue;
    const id = crypto.randomUUID(), reasons = why(engine, s), P = PUB[engine];
    const validUntil = s.state.limit ? Number(s.state.validUntil) : at + 10 * MIN;
    inserts.push({ id, engine, side: s.side, signal_at: iso(at), entry: round(s.entry), stop: round(s.stop), target: s.target == null ? null : round(s.target),
      levels: s.levels?.map(round) ?? null, status: "PENDING", state: { ...s.state, pubReasons: reasons } });
    pubs.push({ engine, row: { id, symbol: SYM, timeframe: P.tf, side: s.side, entry: round(s.entry), stop: round(s.stop), take_profit: s.target == null ? null : round(s.target),
      leverage: leverageFor(s.entry, s.stop), confidence: 50, status: "PENDING", signal_at: iso(at + P.off), bar_time: iso(at - P.tfMs), source: "live",
      valid_until: iso(validUntil), engine: P.id, current_stop: round(s.stop), stop_phase: "initial", reasons,
      events: s.levels ? s.levels.map((p, i) => ({ type: "grid_level", stage: i + 1, price: round(p), units: [1, 1, 2][i] })) : [] } });
  }
  let ids: string[] = [];
  if (inserts.length) {
    const res = await rest("ha_gold_lab_signals?on_conflict=engine,signal_at&select=id", { method: "POST", body: JSON.stringify(inserts),
      headers: { Prefer: "resolution=ignore-duplicates,return=representation" } });
    ids = ((await res.json()) as { id: string }[]).map(x => x.id);
    // ha_signals insert triggers push + Telegram exactly like crypto signals.
    for (const p of pubs.filter(p => ids.includes(String(p.row.id))))
      await pubWrite(p.engine, "ha_signals", "POST", p.row).catch(e => console.error("pub", String(e)));
  }
  return { open: open.length, settled, inserted: ids.length, last5: iso(b5.t[b5.t.length - 1] ?? 0) };
}

Deno.serve(async (req) => {
  const secret = req.headers.get("x-cron-secret") ?? "";
  if (secret.length < 32) return Response.json({ ok: false }, { status: 401 });
  const ok = await rpc<boolean>("ha_verify_cron_secret", { p_secret: secret }).catch(() => false);
  if (ok !== true) return Response.json({ ok: false }, { status: 401 });
  try { return Response.json({ ok: true, ...(await run(Date.now())) }); }
  catch (e) { console.error(String(e)); return Response.json({ ok: false, error: String(e).slice(0, 300) }, { status: 500 }); }
});
