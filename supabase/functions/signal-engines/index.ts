// Supabase Edge Function `signal-engines` (verify_jwt = false; pg_cron with x-cron-secret).
// Publishes the two frequent signal categories to customers (rows in public.ha_signals):
//
//   body {mode: "publish-swing"}  1 min after each 4h close -> new swing entries
//   body {mode: "publish-intra"}  1 min after each 15m close -> new intraday entries
//   body {mode: "watch"}          every minute -> 1m candles manage open stops
//   body {mode: "slow"|"fast"}    old crons: settle and publish (kept so a deploy
//                                 before the cron migration still manages trades)
//
// Entries: 4h close beyond the prior 55-bar channel, and a 15m VWAP pullback whose
// limit is at most INTRADAY_ENTRY.maxPullbackFromCloseR behind the close.
// Exits are lib/trading/v2/exit-policy.ts: breakeven at +1R, 50% off at +1.5R, the
// rest trailed at 2× ATR, and a time stop when +1R never prints. Deploy with the
// Supabase CLI from this repo so those imports are bundled.
// `stop` stays the initial stop. `current_stop` is the live one and only moves in profit.
// Every write carries x-engine so the table guard lets only this engine touch its own rows.
// The correlation cap counts this engine's own book. A MISSED or EXPIRED cancel
// blocks the same symbol and side until REPUBLISH_COOLDOWN elapses.
import { SWING_LIVE_UNIVERSE, SWING_MAX_PER_SIDE } from "../../../lib/trading/v2/universe.ts";
import {
  EXIT_PROFILES, blendedPct, blendedR, statusForClose, stepExit,
} from "../../../lib/trading/v2/exit-policy.ts";
import { INITIAL_STOP, initialStop } from "../../../lib/trading/v2/initial-stop.ts";
import { correlationAllows } from "../../../lib/trading/v2/correlation-cap.ts";
import { intradayVwapEntry } from "../../../lib/trading/v2/intraday-entry.ts";
import { clockExpired, stepPending, timeCapCandlesFor } from "../../../lib/trading/v2/pending-validity.ts";
import { REPUBLISH_COOLDOWN, cooldownMs, republishBlocked, type CancelStamp } from "../../../lib/trading/v2/republish-cooldown.ts";
import type { ExitState } from "../../../lib/trading/v2/exit-policy.ts";

declare const Deno: { env: { get(name: string): string | undefined }; serve(h: (req: Request) => Response | Promise<Response>): void };

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const BYBIT = "https://api.bybit.id";
const MIN = 60_000, H = 3_600_000, H4 = 4 * H;
const SLIP = 0.0002;
const SWING = "swing-4h", INTRA = "intraday-15m";
const SWING_UNIVERSE: readonly string[] = SWING_LIVE_UNIVERSE;
const INTRA_UNIVERSE = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "BNBUSDT", "DOGEUSDT", "ADAUSDT", "AVAXUSDT", "LINKUSDT", "SUIUSDT", "LTCUSDT", "DOTUSDT"];
const M15 = 15 * MIN;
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
function atr(c: K[], p = 14) {
  const o: number[] = [];
  c.forEach((x, i) => {
    const tr = i ? Math.max(x.h - x.l, Math.abs(x.h - c[i - 1].c), Math.abs(x.l - c[i - 1].c)) : x.h - x.l;
    o.push(i < p ? (i ? (o[i - 1] * i + tr) / (i + 1) : tr) : (o[i - 1] * (p - 1) + tr) / p);
  });
  return o;
}
const iso = (t: number) => new Date(t).toISOString();
/** Leverage that a 1% account risk needs at this stop distance, capped at 5x like the rest of the app. */
const leverageFor = (entry: number, stop: number) => Math.min(5, Math.max(1, Math.ceil(1 / ((Math.abs(entry - stop) / entry) * 100))));

// ---------- Swing 4J ----------
type SwingRow = { id: string; symbol: string; side: Side; entry: string; stop: string; signal_at: string; status: string;
  filled_at: string | null; exit_level: string | null; extreme: string | null; last_checked_at: string | null;
  current_stop: string | null; stop_phase: ExitState["phase"] | null; partial_price: string | null;
  reached_1r: boolean | null };

const num = (v: string | number | null | undefined) => v == null || v === "" ? null : +v;
const round = (v: number, d = 8) => Number(v.toFixed(d));
/** Market-style fill is a touch worse than the level. Limit targets stay on the level. */
const slipped = (price: number, dir: number) => price * (1 - dir * SLIP);

function atrAsOf(bars: K[], values: number[], time: number, barMs: number) {
  let v = values.length ? values[values.length - 1] : 0;
  for (let i = 0; i < bars.length; i++) { if (bars[i].t + barMs <= time) v = values[i]; else break; }
  return v;
}

function exitPatch(engine: string, id: string, state: ExitState, close: { price: number; reason: string; at: number }, profile: { partialFraction: number }, dir: number, slip: boolean, stopAt: number | null, partialAt: number | null = null) {
  const exit = round(slip && close.reason !== "target" ? slipped(close.price, dir) : close.price);
  const r = blendedR(state, exit, profile.partialFraction);
  const pct = blendedPct(state, exit, profile.partialFraction);
  return patch(engine, id, {
    status: statusForClose(close.reason as "stop", r), entry: round(state.entry), stop: round(state.initialStop),
    filled_at: iso(state.filledAt), closed_at: iso(close.at), exit_price: exit, exit_reason: close.reason,
    exit_level: round(state.stop), current_stop: round(state.stop), stop_phase: state.phase, extreme: round(state.extreme),
    partial_price: state.partialPrice == null ? null : round(state.partialPrice),
    partial_fraction: state.partialPrice == null ? null : profile.partialFraction,
    reached_1r: state.reached1R, ...(stopAt !== null ? { stop_updated_at: iso(stopAt) } : {}),
    ...(partialAt !== null ? { partial_at: iso(partialAt) } : {}),
    result_r: Number(r.toFixed(4)), result_pct: Number(pct.toFixed(4)),
  });
}

async function swingSettle(row: SwingRow, now: number, pace: "hour" | "minute" = "hour") {
  const dir = row.side === "LONG" ? 1 : -1;
  const signalAt = Date.parse(row.signal_at);
  const publishedDist = Math.abs(+row.entry - +row.stop);
  const profile = EXIT_PROFILES[SWING];
  const stepMs = pace === "minute" ? MIN : H;
  let filledAt = row.filled_at ? Date.parse(row.filled_at) : null;
  let entry = +row.entry;
  let initialStop = +row.stop;
  // Resume from the last candle this job already consumed, so a new rule cannot
  // invent a fill in candles the previous stop already survived.
  let from = filledAt && row.last_checked_at ? Math.floor(Date.parse(row.last_checked_at) / stepMs) * stepMs : signalAt;
  const paceBars = pace === "minute"
    ? klines(row.symbol, "1", 180, now, from)
    : klines(row.symbol, "60", 1000, now, from, from + 999 * H);
  const [h1, b4] = await Promise.all([paceBars, klines(row.symbol, "240", 400, now)]);
  const a4 = atr(b4);
  let state: ExitState | null = null;
  if (filledAt !== null) {
    const stored = num(row.current_stop) ?? num(row.exit_level) ?? initialStop;
    const extreme = num(row.extreme) ?? entry;
    state = {
      side: row.side, entry, initialStop, stop: stored, phase: row.stop_phase ?? "initial",
      extreme, partialPrice: num(row.partial_price), reached1R: row.reached_1r === true, filledAt,
    };
  }
  let stopAt: number | null = null;
  let partialAt: number | null = null; // when TP1 (the partial) filled, recorded once
  for (const k of h1) {
    if (k.t < from) continue;
    if (filledAt === null) {
      const published = +row.entry;
      // Stay pending until the published entry actually trades. Cancellation is
      // the 1-minute validity pass, not "the first candle was not the signal bar".
      if (!(k.l <= published && published <= k.h)) { from = k.t + stepMs; continue; }
      entry = published * (1 + dir * SLIP);
      filledAt = k.t;
      initialStop = entry - dir * publishedDist;
      state = {
        side: row.side, entry, initialStop, stop: initialStop, phase: "initial",
        extreme: entry, partialPrice: null, reached1R: false, filledAt,
      };
    }
    if (!state) return;
    const step = stepExit(state, { open: k.o, high: k.h, low: k.l, close: k.c, time: k.t, durationMs: stepMs }, atrAsOf(b4, a4, k.t + stepMs, H4), profile, null);
    state = step.state;
    if (step.stopMoved) stopAt = k.t + stepMs;
    if (step.partialFill !== null) partialAt = k.t + stepMs;
    if (step.close) return exitPatch(SWING, row.id, state, { ...step.close, at: k.t + stepMs }, profile, dir, true, stopAt, partialAt);
    from = k.t + stepMs;
  }
  if (filledAt === null || !state) return patch(SWING, row.id, {});
  return patch(SWING, row.id, {
    status: "OPEN", entry: round(state.entry), stop: round(state.initialStop), filled_at: iso(filledAt),
    exit_level: round(state.stop), current_stop: round(state.stop), stop_phase: state.phase, extreme: round(state.extreme),
    partial_price: state.partialPrice == null ? null : round(state.partialPrice),
    partial_fraction: state.partialPrice == null ? null : profile.partialFraction,
    reached_1r: state.reached1R, last_checked_at: iso(from),
    ...(stopAt !== null ? { stop_updated_at: iso(stopAt) } : {}),
    ...(partialAt !== null ? { partial_at: iso(partialAt) } : {}),
  });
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
    const profile = INITIAL_STOP["swing-4h"];
    const chosen = initialStop({ side, entry: c, atr: atr(b)[i], priorBars: b.slice(Math.max(0, i - profile.structureLookback), i), profile });
    const stop = chosen.stop;
    const stopPct = (chosen.distance / c) * 100;
    found.set(symbol, { engine: SWING, source: "live", symbol, timeframe: "4h", side, entry: c, stop, take_profit: null,
      exit_level: stop, current_stop: stop, stop_phase: "initial", leverage: leverageFor(c, stop), confidence: 50, status: "PENDING",
      signal_at: iso(signalAt), bar_time: iso(b[i].t), valid_until: iso(signalAt + timeCapCandlesFor(SWING)! * H4),
      reasons: [`Close 4 jam ${side === "LONG" ? "di atas high" : "di bawah low"} 55 candle (${side === "LONG" ? hh : ll})`, `Stop awal ${stopPct.toFixed(1)}% (struktur atau 1,5× ATR, maks 2,5%). Breakeven di +1R, 50% di +1,5R, sisanya trailing 2× ATR`] });
  });
  const perSide = (s: Side) => open.filter(r => r.side === s).length;
  const [live, cooling] = await Promise.all([liveSides(), recentCancels(SWING, now)]);
  const rows: Record<string, unknown>[] = [];
  const accepted: { symbol: string; side: Side; engine: string }[] = [];
  for (const symbol of SWING_UNIVERSE) {
    const row = found.get(symbol);
    if (!row) continue;
    const side = row.side as Side;
    if (perSide(side) + rows.filter(x => x.side === side).length >= SWING_MAX_PER_SIDE) continue;
    if (republishBlocked(cooling, { symbol, side, engine: SWING }, now)) continue;
    if (!correlationAllows([...live, ...accepted], { symbol, side, engine: SWING })) continue;
    accepted.push({ symbol, side, engine: SWING });
    rows.push(row);
  }
  await insert(SWING, rows);
  return rows.length;
}

// ---------- Intraday 15m ----------
type IntraRow = { id: string; symbol: string; side: Side; entry: string; stop: string; take_profit: string; signal_at: string; status: string;
  filled_at: string | null; last_checked_at: string | null; current_stop: string | null; stop_phase: ExitState["phase"] | null;
  partial_price: string | null; extreme: string | null; reached_1r: boolean | null };

async function intraSettle(row: IntraRow, now: number) {
  const signalAt = Date.parse(row.signal_at), dir = row.side === "LONG" ? 1 : -1;
  const entry = +row.entry, initialStop = +row.stop, tp = +row.take_profit;
  const profile = EXIT_PROFILES[INTRA];
  const bars = (await klines(row.symbol, "15", 80, now, signalAt, signalAt + 79 * M15)).filter(k => k.t >= signalAt);
  const a = atr(bars.length ? bars : []);
  let filled = row.filled_at ? bars.findIndex(b => b.t === Date.parse(row.filled_at!)) : -1;
  const cap = timeCapCandlesFor(INTRA)!;
  if (filled < 0 && !row.filled_at) {
    for (let j = 0; j < bars.length && j < cap; j++) if (bars[j].l <= entry && entry <= bars[j].h) { filled = j; break; }
  }
  if (filled < 0) return bars.length >= cap ? patch(INTRA, row.id, { status: "EXPIRED", cancel_reason: "EXPIRED", closed_at: iso((bars[cap - 1] ?? bars.at(-1)!).t + M15) }) : undefined;
  const filledAt = bars[filled].t;
  // First run has no cursor: walk the whole short life (at most ~9h). Later runs resume.
  const cursor = row.last_checked_at ? Date.parse(row.last_checked_at) : filledAt;
  const stored = num(row.current_stop) ?? initialStop;
  let state: ExitState = {
    side: row.side, entry, initialStop, stop: stored, phase: row.stop_phase ?? "initial",
    extreme: num(row.extreme) ?? entry, partialPrice: num(row.partial_price), reached1R: row.reached_1r === true, filledAt,
  };
  let from = cursor;
  let stopAt: number | null = null;
  let partialAt: number | null = null; // when TP1 (the partial) filled, recorded once
  for (let k = filled; k < bars.length; k++) {
    const b = bars[k];
    if (b.t + M15 <= cursor) continue;
    const step = stepExit(state, { open: b.o, high: b.h, low: b.l, close: b.c, time: b.t, durationMs: M15 }, a[k] ?? 0, profile, k === filled ? null : tp);
    state = step.state;
    if (step.stopMoved) stopAt = b.t + M15;
    if (step.partialFill !== null) partialAt = b.t + M15;
    if (step.close) return exitPatch(INTRA, row.id, state, { ...step.close, at: b.t + M15 }, profile, dir, true, stopAt, partialAt);
    from = b.t + M15;
  }
  return patch(INTRA, row.id, {
    status: "OPEN", filled_at: iso(filledAt), stop: round(initialStop),
    exit_level: round(state.stop), current_stop: round(state.stop), stop_phase: state.phase, extreme: round(state.extreme),
    partial_price: state.partialPrice == null ? null : round(state.partialPrice),
    partial_fraction: state.partialPrice == null ? null : profile.partialFraction,
    reached_1r: state.reached1R, last_checked_at: iso(from),
    ...(stopAt !== null ? { stop_updated_at: iso(stopAt) } : {}),
    ...(partialAt !== null ? { partial_at: iso(partialAt) } : {}),
  });
}

async function intraScan(now: number, busy: Set<string>) {
  const barClose = Math.floor(now / M15) * M15;
  if (now - barClose >= 5 * MIN) return 0;
  const rows: Record<string, unknown>[] = [];
  await inBatches(INTRA_UNIVERSE.filter(s => !busy.has(s)), 6, async symbol => {
    const c = await klines(symbol, "15", 1000, now);
    if (!c.length || c.at(-1)!.t + M15 !== barClose) return;
    const o = intradayVwapEntry(c);
    if (!o) return;
    rows.push({ engine: INTRA, source: "live", symbol, timeframe: "15m", side: o.side, entry: o.entry, stop: o.stop, take_profit: o.tp,
      current_stop: o.stop, stop_phase: "initial", leverage: leverageFor(o.entry, o.stop), confidence: 50, status: "PENDING", signal_at: iso(barClose), bar_time: iso(barClose - M15),
      valid_until: iso(barClose + timeCapCandlesFor(INTRA)! * M15),
      reasons: o.reasons });
  });
  const [live, cooling] = await Promise.all([liveSides(), recentCancels(INTRA, now)]);
  const kept: Record<string, unknown>[] = [];
  const accepted: { symbol: string; side: Side; engine: string }[] = [];
  for (const symbol of INTRA_UNIVERSE) {
    const row = rows.find(r => r.symbol === symbol);
    if (!row) continue;
    const side = row.side as Side;
    if (republishBlocked(cooling, { symbol, side, engine: INTRA }, now)) continue;
    if (!correlationAllows([...live, ...accepted], { symbol, side, engine: INTRA })) continue;
    accepted.push({ symbol, side, engine: INTRA });
    kept.push(row);
  }
  await insert(INTRA, kept);
  return kept.length;
}

async function liveSides(): Promise<{ symbol: string; side: Side; engine: string }[]> {
  return select(SWING, "ha_signals?select=symbol,side,engine&source=eq.live&status=in.(PENDING,OPEN)&limit=300");
}

async function recentCancels(engine: string, now: number): Promise<CancelStamp[]> {
  const windowMs = cooldownMs(engine);
  if (windowMs == null) return [];
  const since = new Date(now - windowMs).toISOString();
  const rows = await select<{ symbol: string; side: Side; cancel_reason: string | null; closed_at: string | null }[]>(
    engine,
    `ha_signals?select=symbol,side,cancel_reason,closed_at&engine=eq.${engine}&source=eq.live&status=eq.EXPIRED&cancel_reason=in.(${REPUBLISH_COOLDOWN.reasons.join(",")})&closed_at=gte.${since}&order=closed_at.desc&limit=300`,
  );
  return rows.flatMap(r => {
    const closedAt = r.closed_at ? Date.parse(r.closed_at) : NaN;
    if (!Number.isFinite(closedAt)) return [];
    return [{ symbol: r.symbol, side: r.side, engine, reason: r.cancel_reason, closedAt }];
  });
}

// ---------- runs ----------
async function slow(now: number) {
  const cols = "id,symbol,side,entry,stop,signal_at,status,filled_at,exit_level,extreme,last_checked_at,current_stop,stop_phase,partial_price,reached_1r";
  const q = `ha_signals?select=${cols}&engine=eq.${SWING}&source=eq.live&status=in.(PENDING,OPEN)&limit=200`;
  const active = await select<SwingRow[]>(SWING, q);
  await inBatches(active, 5, r => swingSettle(r, now));
  const still = await select<SwingRow[]>(SWING, q);
  return { settled: active.length, inserted: await swingScan(now, still) };
}
async function publishSwing(now: number) {
  const q = `ha_signals?select=id,symbol,side,entry,stop,signal_at,status&engine=eq.${SWING}&source=eq.live&status=in.(PENDING,OPEN)&limit=200`;
  const open = await select<SwingRow[]>(SWING, q);
  return { inserted: await swingScan(now, open) };
}
async function publishIntra(now: number) {
  const q = `ha_signals?select=symbol&engine=eq.${INTRA}&source=eq.live&status=in.(PENDING,OPEN)&limit=200`;
  const open = await select<{ symbol: string }[]>(INTRA, q);
  return { inserted: await intraScan(now, new Set(open.map(r => r.symbol))) };
}

type WatchRow = { id: string; symbol: string; side: Side; entry: string; stop: string; take_profit?: string | null;
  filled_at: string | null; last_checked_at: string | null; current_stop: string | null; stop_phase: ExitState["phase"] | null;
  partial_price: string | null; extreme: string | null; reached_1r: boolean | null };

/** Move stops off the last closed 1-minute candles. Does not publish entries. */
async function minuteManage(engine: string, row: WatchRow, now: number, profile: (typeof EXIT_PROFILES)["intraday-15m"], target: number | null, atrInterval: string, atrMs: number) {
  if (!row.filled_at) return;
  const dir = row.side === "LONG" ? 1 : -1;
  const from = Date.parse(row.last_checked_at ?? row.filled_at);
  const [mins, higher] = await Promise.all([
    klines(row.symbol, "1", 180, now, from),
    atrInterval ? klines(row.symbol, atrInterval, 200, now) : Promise.resolve([] as K[]),
  ]);
  const a = atr(higher);
  let state: ExitState = {
    side: row.side, entry: +row.entry, initialStop: +row.stop,
    stop: num(row.current_stop) ?? +row.stop, phase: row.stop_phase ?? "initial",
    extreme: num(row.extreme) ?? +row.entry, partialPrice: num(row.partial_price),
    reached1R: row.reached_1r === true, filledAt: Date.parse(row.filled_at),
  };
  let cursor = from;
  let stopAt: number | null = null;
  let partialAt: number | null = null; // when TP1 (the partial) filled, recorded once
  for (const k of mins) {
    if (k.t + MIN <= from) continue;
    const step = stepExit(state, { open: k.o, high: k.h, low: k.l, close: k.c, time: k.t, durationMs: MIN }, higher.length ? atrAsOf(higher, a, k.t + MIN, atrMs) : 0, profile, target);
    state = step.state;
    if (step.stopMoved) stopAt = k.t + MIN;
    if (step.partialFill !== null) partialAt = k.t + MIN;
    if (step.close) return exitPatch(engine, row.id, state, { ...step.close, at: k.t + MIN }, profile, dir, true, stopAt, partialAt);
    cursor = k.t + MIN;
  }
  if (cursor === from) return;
  const body: Record<string, unknown> = {
    status: "OPEN", current_stop: round(state.stop), stop_phase: state.phase, extreme: round(state.extreme),
    partial_price: state.partialPrice == null ? null : round(state.partialPrice),
    partial_fraction: state.partialPrice == null ? null : profile.partialFraction,
    reached_1r: state.reached1R, last_checked_at: iso(cursor),
  };
  // Trend uses exit_level for the daily channel, not the protective stop.
  if (engine !== "trend-d1") body.exit_level = round(state.stop);
  if (stopAt !== null) body.stop_updated_at = iso(stopAt);
  if (partialAt !== null) body.partial_at = iso(partialAt);
  return patch(engine, row.id, body);
}

type PendingRow = { id: string; symbol: string; side: Side; entry: string; stop: string; signal_at: string; status: string; filled_at: string | null };

/** Price rules on closed 1-minute candles. Returns true when the row was cancelled. */
async function invalidatePending(engine: string, row: PendingRow, now: number) {
  if (row.filled_at || row.status !== "PENDING") return false;
  const signalAt = Date.parse(row.signal_at);
  const entry = +row.entry;
  const mins = await klines(row.symbol, "1", 1000, now, signalAt);
  for (const k of mins) {
    if (k.t < signalAt) continue;
    if (k.l <= entry && entry <= k.h) return false;
    const step = stepPending(
      { side: row.side, entry, stop: +row.stop, signalAt, engine },
      { high: k.h, low: k.l, time: k.t, durationMs: MIN },
    );
    if (step.action === "cancel") {
      await patch(engine, row.id, { status: "EXPIRED", cancel_reason: step.reason, closed_at: iso(step.at) });
      return true;
    }
  }
  const clock = clockExpired(signalAt, engine, now);
  if (clock.action === "cancel") {
    await patch(engine, row.id, { status: "EXPIRED", cancel_reason: clock.reason, closed_at: iso(clock.at) });
    return true;
  }
  return false;
}

async function watch(now: number) {
  const swingQ = `ha_signals?select=id,symbol,side,entry,stop,signal_at,status,filled_at,exit_level,extreme,last_checked_at,current_stop,stop_phase,partial_price,reached_1r&engine=eq.${SWING}&source=eq.live&status=in.(PENDING,OPEN)&limit=200`;
  const intraQ = `ha_signals?select=id,symbol,side,entry,stop,take_profit,signal_at,status,filled_at,last_checked_at,current_stop,stop_phase,partial_price,extreme,reached_1r&engine=eq.${INTRA}&source=eq.live&status=in.(PENDING,OPEN)&limit=200`;
  const trendQ = `ha_signals?select=id,symbol,side,entry,stop,filled_at,last_checked_at,current_stop,stop_phase,partial_price,extreme,reached_1r&engine=eq.trend-d1&source=eq.live&status=eq.OPEN&limit=100`;
  const [swing, intra, trend] = await Promise.all([
    select<SwingRow[]>(SWING, swingQ),
    select<IntraRow[]>(INTRA, intraQ),
    select<WatchRow[]>("trend-d1", trendQ),
  ]);
  await inBatches(swing, 4, async r => {
    if (!r.filled_at && await invalidatePending(SWING, r, now)) return;
    return swingSettle(r, now, "minute");
  });
  await inBatches(intra, 4, async r => {
    if (!r.filled_at && await invalidatePending(INTRA, r, now)) return;
    return r.filled_at ? minuteManage(INTRA, r, now, EXIT_PROFILES[INTRA], num(r.take_profit), "15", M15) : intraSettle(r, now);
  });
  await inBatches(trend, 4, r => minuteManage("trend-d1", r, now, EXIT_PROFILES["trend-d1"], null, "60", H));
  return { watch: { swing: swing.length, intra: intra.length, trend: trend.length } };
}

async function fast(now: number) {
  const q = `ha_signals?select=id,symbol,side,entry,stop,take_profit,signal_at,status,filled_at,last_checked_at,current_stop,stop_phase,partial_price,extreme,reached_1r&engine=eq.${INTRA}&source=eq.live&status=in.(PENDING,OPEN)&limit=200`;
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
  const mode = body.mode ?? "slow";
  try {
    const ran = mode === "fast" ? await fast(now)
      : mode === "watch" ? await watch(now)
      : mode === "publish-swing" ? await publishSwing(now)
      : mode === "publish-intra" ? await publishIntra(now)
      : await slow(now);
    return Response.json({ ok: true, mode, ...ran });
  } catch (e) { return Response.json({ ok: false, error: String(e).slice(0, 300) }, { status: 500 }); }
});
