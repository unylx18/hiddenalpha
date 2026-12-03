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
