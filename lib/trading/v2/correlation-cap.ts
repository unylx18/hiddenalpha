/**
 * How many positions may point the same way inside one correlated group.
 * Majors listed by the owner: BTC, ETH, ETC, ATOM, AVAX, TRX, XRP.
 * Coins outside every group are not capped by this rule (the per-engine
 * side cap still applies).
 *
 * The count is per engine when both the open row and the candidate name one.
 * A daily trend short does not consume the swing or intraday cap. Rows that
 * name no engine still count, so an untagged book cannot slip past the cap.
 * Callers that omit `engine` keep the old global count.
 */
export const CORRELATION = {
  maxSameDirection: 3,
  groups: {
    majors: ["BTCUSDT", "ETHUSDT", "ETCUSDT", "ATOMUSDT", "AVAXUSDT", "TRXUSDT", "XRPUSDT"],
  },
} as const;

export type OpenSide = { symbol: string; side: "LONG" | "SHORT"; engine?: string };

function sameBook(open: OpenSide, candidate: OpenSide): boolean {
  if (candidate.engine == null || open.engine == null) return true;
  return open.engine === candidate.engine;
}

export function correlationAllows(
  open: readonly OpenSide[],
  candidate: OpenSide,
  cfg: { maxSameDirection: number; groups: Record<string, readonly string[]> } = CORRELATION,
): boolean {
  const group = Object.values(cfg.groups).find(g => g.includes(candidate.symbol));
  if (!group) return true;
  const n = open.filter(o => o.side === candidate.side && group.includes(o.symbol) && sameBook(o, candidate)).length;
  return n < cfg.maxSameDirection;
}
