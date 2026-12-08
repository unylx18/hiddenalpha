/**
 * Results in money instead of R. A user picks their capital and how much of it they risk per
 * signal; a result of r (multiples of the stop distance) is then r x capital x risk%.
 * Results are before exchange fees.
 */
export type Stake = { capital: number; riskPct: number };
export const DEFAULT_STAKE: Stake = { capital: 10_000, riskPct: 1 };
export const STAKE_KEY = "hiddenalpha:stake";
export const RISK_OPTIONS = [0.5, 1, 2] as const;

export function parseStake(raw: string | null | undefined): Stake {
  try {
    const v = JSON.parse(raw ?? "null") as Partial<Stake> | null;
    const capital = Number(v?.capital), riskPct = Number(v?.riskPct);
    return {
      capital: Number.isFinite(capital) && capital >= 10 && capital <= 100_000_000 ? Math.round(capital) : DEFAULT_STAKE.capital,
      riskPct: (RISK_OPTIONS as readonly number[]).includes(riskPct) ? riskPct : DEFAULT_STAKE.riskPct,
    };
  } catch { return DEFAULT_STAKE; }
}

/** Money made or lost on one signal for this stake. */
export function pnlUsd(r: number | null | undefined, stake: Stake): number {
  if (r === null || r === undefined || !Number.isFinite(r)) return 0;
  return r * stake.capital * (stake.riskPct / 100);
}

/** "+$1,010", "-$180", "$0". Whole dollars from $100 up, cents below. */
export function formatUsd(v: number, opts: { sign?: boolean } = {}): string {
  const a = Math.abs(v);
  const digits = a >= 100 || a === 0 ? 0 : 2;
  const body = a.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const sign = v > 0 ? (opts.sign === false ? "" : "+") : v < 0 ? "-" : "";
  return `${sign}$${body}`;
}

/** Compact capital label, e.g. "$10rb", "$1,2jt". */
export function compactCapital(v: number): string {
  if (v >= 1_000_000) return `$${(v / 1_000_000).toLocaleString("id-ID", { maximumFractionDigits: 1 })}jt`;
  if (v >= 1_000) return `$${(v / 1_000).toLocaleString("id-ID", { maximumFractionDigits: 1 })}rb`;
  return `$${v}`;
}

/**
 * The public "journey": one fixed simulated account that follows every published signal.
 * Each trade risks JOURNEY.riskPct of the account's equity at the moment it was entered, so
 * profits compound (and losses shrink the next position). Results are before exchange fees.
 */
export const JOURNEY = { start: 30_000, riskPct: 1, since: "2026-12-03" } as const;

type JourneyTrade = { id: string; resultR: number | null; filledAt: string | null; closedAt: string | null; signalAt?: string; status?: string };
export type JourneyResult = {
  start: number; equity: number; pnl: number; pct: number;
  /** Dollar result of every closed signal, by id. */
  byId: Map<string, number>;
  /** Equity after each close, oldest first. */
  curve: { at: string; equity: number; id: string }[];
};

export function journey(trades: readonly JourneyTrade[], start: number = JOURNEY.start, riskPct: number = JOURNEY.riskPct): JourneyResult {
  const closed = trades
    .filter(t => t.closedAt && Number.isFinite(Date.parse(t.closedAt)) && t.resultR !== null && Number.isFinite(Number(t.resultR))
      && (!t.status || t.status === "WIN" || t.status === "LOSS" || t.status === "TIMEOUT"))
    .slice()
    .sort((a, b) => Date.parse(a.closedAt!) - Date.parse(b.closedAt!) || a.id.localeCompare(b.id));
  const byId = new Map<string, number>();
  const curve: JourneyResult["curve"] = [];
  const done: { at: number; cumulativePnl: number }[] = [];
  let equity = start;
  for (const t of closed) {
    // Equity when this trade was entered: start plus every result that closed before its entry.
    const entered = Date.parse(t.filledAt ?? t.signalAt ?? t.closedAt!);
    // Binary-search the immutable prefix of closed P&L at entry (O(log n)).
    let lo = 0, hi = done.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (done[mid].at <= entered) lo = mid + 1; else hi = mid;
    }
    const base = start + (done[lo - 1]?.cumulativePnl ?? 0);
    const pnl = Number(t.resultR) * Math.max(0, base) * (riskPct / 100);
    byId.set(t.id, pnl);
    done.push({ at: Date.parse(t.closedAt!), cumulativePnl: (done[done.length - 1]?.cumulativePnl ?? 0) + pnl });
    equity += pnl;
    curve.push({ at: t.closedAt!, equity, id: t.id });
  }
  return { start, equity, pnl: equity - start, pct: start ? ((equity - start) / start) * 100 : 0, byId, curve };
}
