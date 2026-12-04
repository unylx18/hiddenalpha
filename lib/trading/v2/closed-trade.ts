/**
 * One definition of a finished signal, shared by /signals and /track-record.
 * A row is closed only when the engine has set WIN, LOSS or TIMEOUT.
 * EXPIRED ("Tidak tereksekusi") never enters the track record.
 */

export const CLOSED_STATUSES = ["WIN", "LOSS", "TIMEOUT"] as const;
export type ClosedStatus = (typeof CLOSED_STATUSES)[number];

export function isClosedStatus(status: string | null | undefined): status is ClosedStatus {
  return status === "WIN" || status === "LOSS" || status === "TIMEOUT";
}

export type ClosedTradeFields = {
  status: string;
  exitPrice: number | null;
  closedAt: string | null;
  resultR: number | null;
  resultPct: number | null;
};

/** Fields a finished signal is allowed to show. Open rows contribute nothing. */
export function closedTradeView(row: ClosedTradeFields): ClosedTradeFields & { closed: boolean } {
  const closed = isClosedStatus(row.status);
  if (!closed) return { closed: false, status: row.status, exitPrice: null, closedAt: null, resultR: null, resultPct: null };
  return {
    closed: true,
    status: row.status,
    exitPrice: finite(row.exitPrice),
    closedAt: row.closedAt,
    resultR: finite(row.resultR),
    resultPct: finite(row.resultPct),
  };
}

function finite(v: number | null): number | null {
  return v === null || v === undefined || !Number.isFinite(v) ? null : v;
}

/** "+1,20R", "-0,40R", or an em dash when the engine did not store a result. */
export function formatR(r: number | null | undefined): string {
  if (r === null || r === undefined || !Number.isFinite(r)) return "—";
  const sign = r > 0 ? "+" : r < 0 ? "-" : "";
  return `${sign}${Math.abs(r).toFixed(2).replace(".", ",")}R`;
}
