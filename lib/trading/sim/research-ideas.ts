/**
 * Research run "ideas-2026-12-11": signal ideas on 1h that the earlier searches did not cover (pure price patterns
 * on 5m–30m failed in runs scalp-2026-12-10 and mover-2026-12-11). Pre-registered 11 Dec 2026 before any result.
 *
 * Universe: the live 29. Signals 1 Jan 2025 → 3 Dec 2026; dev = before 3 Jun 2026, hold = 3 Jun → 3 Dec 2026.
 * Trade mechanics (all variants): entry at the open of the 1h candle at signal time; risk d = k × ATR14(1h) of the
 * previous candle, clamped to 0.5%–5% of entry; stop checked before target inside a candle; time exit at a close.
 * Cost in R = (2 × 0.055% taker + 2 × 0.02% slippage) × entry / d.
 *
 *  F  Funding fade (crowded positioning). At each 8h funding settlement t, compare the settled rate with the pair's
 *     previous 270 settlements (90 days). Rate ≥ 95th percentile and > 0 → SHORT; ≤ 5th percentile and < 0 → LONG.
 *     F1: k 1.5, target 1.5R, max 24h.   F2: k 2, target 1R, max 12h.
 *     F3: F1 plus price stretched the same way (SHORT only if close ≥ 0.99 × 24h high; LONG if ≤ 1.01 × 24h low).
 *  L  BTC lead–lag. At the close of a 1h candle: BTC moved ≥ x and the pair moved ≤ 0.3 × BTC's move in the same
 *     direction → trade the pair in BTC's direction at the next open. k 1.5, target 1.5R, max 6h.
 *     L1: x = 1.2%.   L2: x = 2%.
 *
 * Amendment (11 Dec, after a one-pair ETH smoke test, before the full run): "beyond the percentile" is strict, and a
 * SHORT also needs the rate above the 0.01% base rate (ties at the base rate made ">=" fire on ordinary settlements).
 *
 * Pass (candidate level, every signal counted): mean R after cost > +0.03 in dev and in hold, dev t ≥ 1.5, and at
 * least 0.5 signals per day across the 29 pairs. A pass goes on to a book-level replay before anything goes live.
 */
import type { K } from "./crypto.ts";

export const IDEAS_RUN = "ideas-2026-12-11";
export const IDEAS_FROM = Date.UTC(2025, 0, 1), IDEAS_TO = Date.UTC(2026, 11, 3), IDEAS_DEV_END = Date.UTC(2026, 5, 3);
export const IDEAS_VARIANTS = ["F1", "F2", "F3", "L1", "L2"] as const;
export type IdeaVariant = (typeof IDEAS_VARIANTS)[number];
export type IdeaCandidate = { variant: IdeaVariant; t: number; score: number; r: number; cost: number; exit_t: number };
export type Funding = { t: number; rate: number };

const H = 3_600_000, COST = 2 * 0.00055 + 2 * 0.0002;

function atr14(b: readonly K[]): number[] {
  const out: number[] = [];
  b.forEach((k, i) => {
    const tr = i ? Math.max(k.h - k.l, Math.abs(k.h - b[i - 1].c), Math.abs(k.l - b[i - 1].c)) : k.h - k.l;
    out.push(i < 14 ? (i ? (out[i - 1] * i + tr) / (i + 1) : tr) : (out[i - 1] * 13 + tr) / 14);
  });
  return out;
}

/** 1:m trade entered at the open of candle j, risk k × atr. Null if it does not finish inside the data. */
function trade(b: readonly K[], j: number, s: 1 | -1, atr: number, k: number, m: number, hours: number) {
  const entry = b[j].o, d = Math.min(0.05 * entry, Math.max(0.005 * entry, k * atr));
  const stop = entry - s * d, tp = entry + s * m * d, cost = (COST * entry) / d;
  for (let i = j; i < b.length && i < j + hours; i++) {
    const c = b[i];
    if (s > 0 ? c.l <= stop : c.h >= stop) {
      const gap = s > 0 ? c.o < stop : c.o > stop;
      return { r: gap ? (s * (c.o - entry)) / d : -1, exit_t: c.t + H, cost };
    }
    if (s > 0 ? c.h >= tp : c.l <= tp) return { r: m, exit_t: c.t + H, cost };
    if (i === j + hours - 1) return { r: (s * (c.c - entry)) / d, exit_t: c.t + H, cost };
  }
  return null;
}

/** h1: the pair's 1h candles; btc: BTC 1h candles (same span); funding: settled rates, oldest first. */
export function ideaCandidates(h1: readonly K[], btc: readonly K[], funding: readonly Funding[], from: number, to: number, isBtc: boolean): IdeaCandidate[] {
  const out: IdeaCandidate[] = [];
  const atr = atr14(h1);
  const at = new Map(h1.map((k, i) => [k.t, i]));
  const add = (variant: IdeaVariant, t: number, score: number, o: ReturnType<typeof trade>) => {
    if (o) out.push({ variant, t, score: Number(score.toFixed(6)), r: Number(o.r.toFixed(4)), cost: Number(o.cost.toFixed(4)), exit_t: o.exit_t });
  };
  // F: funding fade
  for (let n = 270; n < funding.length; n++) {
    const f = funding[n];
    if (f.t < from || f.t >= to) continue;
    const j = at.get(Math.floor(f.t / H) * H);
    if (j === undefined || j < 25) continue;
    const prev = funding.slice(n - 270, n).map(x => x.rate).sort((a, b) => a - b);
    const p95 = prev[Math.floor(0.95 * prev.length)], p5 = prev[Math.floor(0.05 * prev.length)];
    // Strictly beyond the percentile: funding sits at the 0.01% base rate most of the time, so ">=" fired on ordinary
    // settlements (amendment 11 Dec 2026, made after a one-pair ETH smoke test, before the 29-pair run).
    const s: 1 | -1 | 0 = f.rate > p95 && f.rate > 0.0001 ? -1 : f.rate < p5 && f.rate < 0 ? 1 : 0;
    if (!s) continue;
    const a = atr[j - 1];
    add("F1", f.t, f.rate, trade(h1, j, s, a, 1.5, 1.5, 24));
    add("F2", f.t, f.rate, trade(h1, j, s, a, 2, 1, 12));
    let hi = -Infinity, lo = Infinity;
    for (let i = j - 24; i < j; i++) { hi = Math.max(hi, h1[i].h); lo = Math.min(lo, h1[i].l); }
    const c = h1[j - 1].c;
    if (s < 0 ? c >= 0.99 * hi : c <= 1.01 * lo) add("F3", f.t, f.rate, trade(h1, j, s, a, 1.5, 1.5, 24));
  }
  // L: BTC lead–lag (not for BTC itself)
  if (!isBtc) {
    const bAt = new Map(btc.map((k, i) => [k.t, i]));
    for (let j = 1; j < h1.length - 1; j++) {
      const t = h1[j].t + H;
      if (t < from || t >= to) continue;
      const bi = bAt.get(h1[j].t);
      if (bi === undefined || bi < 1) continue;
      const br = btc[bi].c / btc[bi - 1].c - 1, ar = h1[j].c / h1[j - 1].c - 1;
      for (const [v, x] of [["L1", 0.012], ["L2", 0.02]] as const) {
        if (br >= x && ar <= 0.3 * br) add(v, t, br, trade(h1, j + 1, 1, atr[j], 1.5, 1.5, 6));
        else if (br <= -x && ar >= 0.3 * br) add(v, t, -br, trade(h1, j + 1, -1, atr[j], 1.5, 1.5, 6));
      }
    }
  }
  return out;
}
