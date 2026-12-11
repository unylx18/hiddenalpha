/**
 * Scalp 30m replay (preview, 11 Dec 2026). Two setups from the scalping search (run scalp-2026-12-10),
 * the only ones positive before costs in both research periods:
 *   wick   30m candle at a 20-bar extreme, range > 1.5 ATR, wick ≥ 60% of range, volume > 2× avg(50) → fade.
 *          Stop 2 ATR, target 3R.
 *   rsi2T  RSI(2) < 10 (> 90), close above (below) EMA200, 4h trend up (down). Stop 3 ATR, target 1R.
 * Entry at the next 5m open (market, +0.02% slippage). Settled on 5m candles, stop checked first.
 * Time exit after 48 candles of 30m (24 h). Result R is before exchange fees, like every engine on the site.
 * If both setups fire on one symbol at once, the wick setup is taken.
 */
import { SCALP30, type K, type Side, type SimRow } from "./crypto.ts";
import { scalpEvents } from "./research-scalp.ts";

const MIN = 60_000, H = 60 * MIN, M5 = 5 * MIN, M30 = 30 * MIN, SLIP = 0.0002;
const SETUPS = [
  { sig: "wick" as const, k: 2, tp: 3, label: "Wick panjang + volume besar di ujung 20 candle → ambil arah balik" },
  { sig: "rsi2T" as const, k: 3, tp: 1, label: "RSI(2) ekstrem searah tren 4 jam dan EMA200 → ambil pantulan" },
];
const iso = (t: number) => new Date(t).toISOString();
const r8 = (v: number) => Number(v.toFixed(8));
const r4 = (v: number) => Number(v.toFixed(4));
const leverageFor = (entry: number, stop: number) => Math.min(5, Math.max(1, Math.ceil(1 / ((Math.abs(entry - stop) / entry) * 100))));
function firstAt(b: readonly K[], t: number) { let lo = 0, hi = b.length; while (lo < hi) { const m = (lo + hi) >>> 1; if (b[m].t < t) lo = m + 1; else hi = m; } return lo; }

/** m30: 30m bars, h4: 4h bars, m5: 5m bars. Candidates with signals in [from, to). */
export function scalp30Candidates(symbol: string, m30: readonly K[], h4: readonly K[], m5: readonly K[], from: number, to: number): SimRow[] {
  const ev = scalpEvents(m30, M30, h4, 4 * H);
  const picked = new Map<number, { s: 1 | -1; atr: number; setup: (typeof SETUPS)[number] }>();
  for (const setup of [...SETUPS].reverse()) for (const e of ev[setup.sig]) if (e.at >= from && e.at < to) picked.set(e.at, { s: e.s, atr: e.atr, setup });
  const out: SimRow[] = [];
  for (const [at, p] of [...picked.entries()].sort((a, b) => a[0] - b[0])) {
    let j = firstAt(m5, at);
    if (j >= m5.length || m5[j].t !== at) continue;
    const s = p.s, side: Side = s > 0 ? "LONG" : "SHORT", d = p.setup.k * p.atr;
    const entry = m5[j].o * (1 + s * SLIP), stop = entry - s * d, tp = entry + s * p.setup.tp * d;
    const row: SimRow = {
      engine: SCALP30, symbol, timeframe: "30m", side, entry: r8(entry), stop: r8(stop), take_profit: r8(tp), leverage: leverageFor(entry, stop),
      signal_at: iso(at), filled_at: iso(at), closed_at: null, status: "OPEN", exit_price: null, exit_reason: null,
      result_r: null, result_pct: null, cancel_reason: null, partial_price: null,
      reasons: [p.setup.label, `Stop ${p.setup.k}× ATR 30m (${((d / entry) * 100).toFixed(2)}%), target ${p.setup.tp}R, maksimal 24 jam`],
    };
    for (; j < m5.length; j++) {
      const b = m5[j], end = b.t + M5;
      let px: number | null = null, why = "";
      if (s > 0 ? b.o <= stop : b.o >= stop) { px = b.o * (1 - s * SLIP); why = "stop"; }
      else if (s > 0 ? b.l <= stop : b.h >= stop) { px = stop * (1 - s * SLIP); why = "stop"; }
      else if (s > 0 ? b.h >= tp : b.l <= tp) { px = tp; why = "target"; }
      else if (end - at >= 48 * M30) { px = b.c * (1 - s * SLIP); why = "time"; }
      if (px === null) continue;
      const r = (s * (px - entry)) / d;
      Object.assign(row, {
        closed_at: iso(end), exit_price: r8(px), exit_reason: why, result_r: r4(r), result_pct: r4((s * (px - entry) / entry) * 100),
        status: why === "time" ? "TIMEOUT" : r > 0 ? "WIN" : "LOSS",
      });
      break;
    }
    out.push(row);
  }
  return out;
}
