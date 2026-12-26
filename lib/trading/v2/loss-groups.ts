import { isClosedStatus } from "./closed-trade.ts";

type Row = { id: string; status: string; resultR: number | null };
export type LossGroup<T> = { key: string; losses: boolean; rows: T[] };

/** Folds each run of finished signals without profit into one group. Order and rows are kept; nothing is dropped. */
export function groupLosses<T extends Row>(rows: readonly T[], fold: boolean): LossGroup<T>[] {
  const out: LossGroup<T>[] = [];
  for (const row of rows) {
    const losses = fold && isClosedStatus(row.status) && (row.resultR ?? 0) <= 0;
    const last = out[out.length - 1];
    if (losses && last?.losses) last.rows.push(row);
    else out.push({ key: row.id, losses, rows: [row] });
  }
  return out;
}
