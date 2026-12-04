/** Signal-feed metrics and eligibility, independent of trading policy. */
export type LifecycleSignal = { status: string; filledAt?: string | null; resultR?: number | null; validUntil?: string | null };

export function canNotifyNew(s: LifecycleSignal, now = Date.now()): boolean {
  if (s.status === "OPEN") return true;
  if (s.status !== "PENDING") return false;
  return !s.validUntil || Date.parse(s.validUntil) > now;
}

export function lifecycleStats(items: readonly LifecycleSignal[]) {
  const total = items.length;
  const pending = items.filter(s => s.status === "PENDING").length;
  const active = items.filter(s => s.status === "OPEN").length;
  const cancelled = items.filter(s => s.status === "EXPIRED").length;
  const closed = items.filter(s => ["WIN", "LOSS", "TIMEOUT"].includes(s.status));
  const executed = active + closed.length;
  const wins = closed.filter(s => (s.resultR ?? 0) > 0).length;
  const pct = (n: number, d: number) => d ? Math.round(n / d * 1000) / 10 : null;
  return { total, pending, active, cancelled, executed, closed: closed.length, wins,
    executionRate: pct(executed, total), cancellationRate: pct(cancelled, total), winRate: pct(wins, closed.length) };
}
