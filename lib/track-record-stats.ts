/** Pure helpers for the public track record (no network; unit tested). */

/** Below this many closed signals a win rate is mostly noise, so we do not headline it. */
export const MIN_SIGNALS_FOR_STATS = 50;

/** Summary stats computed from the closed list (pure, unit tested). */
export function summarize(rows: { result_r: number | null }[]) {
  const rs = rows.map(r => Number(r.result_r ?? 0));
  const wins = rs.filter(r => r > 0).length;
  let peak = 0, equity = 0, maxDrawdown = 0;
  for (const r of [...rs].reverse()) { // oldest first
    equity += r; peak = Math.max(peak, equity); maxDrawdown = Math.min(maxDrawdown, equity - peak);
  }
  return {
    closed: rs.length,
    wins,
    winRate: rs.length ? wins / rs.length : null,
    netR: rs.reduce((a, b) => a + b, 0),
    avgR: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null,
    maxDrawdown,
  };
}
