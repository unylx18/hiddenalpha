/**
 * Swing 4J on a wider universe (11 Dec 2026, run SWINGX_RUN). Pre-registered before any result was seen.
 *
 * Universe: Bybit linear USDT perpetuals, status Trading, listed before 1 Nov 2024, no stablecoin or
 * metal bases, top 150 by 24h turnover on 11 Dec 2026. The live 29 are a subset.
 * Rule: the live Swing 4J rule unchanged (close beyond the 55-candle high/low on 4h, live exit policy),
 * replayed with the live book rules (one trade per symbol, correlation cap) and a cap of
 * 5 / 10 / 15 / 20 open trades per side.
 * Signals 1 Jan 2025 → 3 Dec 2026; dev before 3 Jun 2026, holdout = the 6-month simulation window.
 * Net R = result R − 0.15% round trip (taker + slippage both sides) ÷ stop distance.
 * Decision rule: take the largest cap whose all-universe net R per trade is > 0 in dev and holdout, and whose
 * trades on the new (non-live-29) symbols are also net positive in both periods. If none qualifies, keep 29 / 5.
 * Evaluated for the top 50, top 100 and top 150 by turnover (added before any result was seen: 24h turnover
 * falls below $1M around rank 100, so liquidity is a real constraint).
 */
import { SWING, selectCandidates, type SimRow } from "./crypto.ts";

export const SWINGX_RUN = "swingx-2026-12-11";
export const SWINGX_FROM = Date.UTC(2025, 0, 1), SWINGX_TO = Date.UTC(2026, 11, 3), SWINGX_DEV_END = Date.UTC(2026, 5, 3);
export const SWINGX_CAPS = [5, 10, 15, 20] as const;
const COST = 0.0015;

export type UniverseStat = { cap: number; set: "all" | "new" | "orig"; split: "dev" | "hold"; n: number; gross: number; net: number; sq: number; wins: number; maxdd: number };

function stats(rows: SimRow[], cap: number, set: UniverseStat["set"], split: UniverseStat["split"]): UniverseStat {
  const closed = rows.filter(r => r.result_r != null && r.closed_at).sort((a, b) => Date.parse(a.closed_at!) - Date.parse(b.closed_at!));
  let gross = 0, net = 0, sq = 0, wins = 0, eq = 0, peak = 0, maxdd = 0;
  for (const r of closed) {
    const g = r.result_r!, n = g - COST * r.entry / Math.abs(r.entry - r.stop);
    gross += g; net += n; sq += n * n; if (n > 0) wins++;
    eq += n; peak = Math.max(peak, eq); maxdd = Math.max(maxdd, peak - eq);
  }
  return { cap, set, split, n: closed.length, gross, net, sq, wins, maxdd };
}

/** candidates: Swing 4J replay candidates of every universe symbol; order: universe by turnover; orig: live 29. */
export function universeStats(candidates: readonly SimRow[], order: readonly string[], orig: readonly string[]): UniverseStat[] {
  const out: UniverseStat[] = [];
  const isOrig = new Set(orig);
  for (const cap of SWINGX_CAPS) {
    const all = selectCandidates(SWING, candidates, { order, maxPerSide: cap });
    const origOnly = selectCandidates(SWING, candidates.filter(c => isOrig.has(c.symbol)), { order, maxPerSide: cap });
    for (const split of ["dev", "hold"] as const) {
      const inSplit = (r: SimRow) => (Date.parse(r.signal_at) < SWINGX_DEV_END) === (split === "dev");
      out.push(stats(all.filter(inSplit), cap, "all", split));
      out.push(stats(all.filter(r => inSplit(r) && !isOrig.has(r.symbol)), cap, "new", split));
      out.push(stats(origOnly.filter(inSplit), cap, "orig", split));
    }
  }
  return out;
}

/**
 * Round 2 (11 Dec 2026, 15:50 WITA): pick pairs by their own edge, then test out of sample.
 * Pre-registered before any 2026 result per symbol was looked at.
 *   Pool: the top 150 above minus the live 29.
 *   Pick (signals in 2025 only, every candidate of the Swing 4J rule, before book rules):
 *     n ≥ 15 closed trades and mean result R ≥ +0.10 (pre-cost, the same bar the live 29 reach: +0.09).
 *     Liquidity: 24h turnover ≥ $1M on 11 Dec 2026.
 *   Test (signals 1 Jan → 3 Dec 2026):
 *     a) candidate level: picked pairs' mean R ≥ +0.06 (≈ cost) and above the not-picked pairs;
 *     b) book level: live 29 + picked, caps 5/10/15/20: net R per trade of the picked pairs' trades > 0
 *        and the combined net R per trade not below the live-29-only book at the same cap.
 *   If (a) and (b) hold, expand the live universe to 29 + picked. Otherwise keep 29.
 */
export const PICK_END = Date.UTC(2026, 0, 1), PICK_MIN_N = 15, PICK_MIN_R = 0.10, PICK_MIN_TURNOVER = 1e6;

/**
 * Round 3 (11 Dec 2026, 17:25 WITA): extra pairs as a separate, smaller book. Pre-registered before any result.
 * Richie's product decision: more variety than the live 29, but the extra pairs should fire rarely and never take
 * a slot from the live 29.
 *   Core book: live 29, cap 5 per side, unchanged.
 *   Extra book (its own slots, own book rules): pool = ranks 30–60 or 30–90 of SWING_UNIVERSE_90,
 *     cap 1 / 2 / 3 per side, filter none or "tight" (initial stop ≤ 1.5% of entry).
 *   Split: dev = signals 1 Jan 2025 → 3 Jun 2026, hold = 3 Jun → 3 Dec 2026 (the 6-month simulation).
 *   Pass: the extra book's net R per trade > 0 in dev and in hold. Among passing configurations take the one with the
 *     most extra trades in hold. If none passes, report it; the live engine stays 29 / 5.
 */
export type ExtraStat = UniverseStat & { pool: number; filter: "none" | "tight" };
export function extraStats(candidates: readonly SimRow[], universe90: readonly string[]): ExtraStat[] {
  const out: ExtraStat[] = [];
  const tight = (r: SimRow) => Math.abs(r.entry - r.stop) / r.entry <= 0.015;
  for (const pool of [60, 90]) {
    const order = universe90.slice(29, pool), inPool = new Set(order);
    for (const filter of ["none", "tight"] as const) {
      const mine = candidates.filter(c => inPool.has(c.symbol) && (filter === "none" || tight(c)));
      for (const cap of [1, 2, 3]) {
        const book = selectCandidates(SWING, mine, { order, maxPerSide: cap });
        for (const split of ["dev", "hold"] as const) {
          const inSplit = (r: SimRow) => (Date.parse(r.signal_at) < SWINGX_DEV_END) === (split === "dev");
          out.push({ ...stats(book.filter(inSplit), cap, "new", split), pool, filter });
        }
      }
    }
  }
  return out;
}
