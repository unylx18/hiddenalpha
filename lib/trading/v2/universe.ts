/**
 * Crypto signal universes (11 Dec 2026).
 * CORE_29: the original Swing 4J list; still used by Trend Harian and the Scalp 30m preview.
 * SWING_UNIVERSE_90: Swing 4J candidate list (live uses the first 60, see SWING_LIVE_UNIVERSE) = CORE_29 first, then the 61 most traded other Bybit USDT
 * perpetuals listed before Nov 2024 (24h turnover on 11 Dec 2026, lowest ≈ $0.8M). The order is the
 * priority when more signals fire at once than the book allows.
 * Research: claude/riset-scalp30-swing-universe-2026-12-11.md (run swingx-2026-12-11). The wider list did not
 * pass the pre-registered test; it was adopted by product decision for signal volume.
 */
export const CORE_29 = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT", "BNBUSDT", "DOGEUSDT", "ADAUSDT", "AVAXUSDT",
  "LINKUSDT", "LTCUSDT", "DOTUSDT", "TRXUSDT", "BCHUSDT", "ETCUSDT", "ATOMUSDT", "NEARUSDT", "FILUSDT", "UNIUSDT",
  "AAVEUSDT", "XLMUSDT", "HBARUSDT", "ALGOUSDT", "ICPUSDT", "INJUSDT", "OPUSDT", "APTUSDT", "ARBUSDT", "SUIUSDT", "SANDUSDT"] as const;
export const SWING_UNIVERSE_90 = [...CORE_29,
  "ZECUSDT", "STRKUSDT", "ENAUSDT", "UMAUSDT", "IOTXUSDT", "1000PEPEUSDT", "ZETAUSDT", "WLDUSDT", "WOOUSDT", "XMRUSDT",
  "APEUSDT", "TAOUSDT", "ONDOUSDT", "JTOUSDT", "TIAUSDT", "ZROUSDT", "WIFUSDT", "MNTUSDT", "CKBUSDT", "GRASSUSDT",
  "NMRUSDT", "AEROUSDT", "PORTALUSDT", "MOVRUSDT", "SEIUSDT", "QNTUSDT", "API3USDT", "WAVESUSDT", "CRVUSDT", "RENDERUSDT",
  "SHIB1000USDT", "DASHUSDT", "JUPUSDT", "MEMEUSDT", "POLUSDT", "PYTHUSDT", "KASUSDT", "WAXPUSDT", "SUSHIUSDT", "SKLUSDT",
  "ZKUSDT", "ETHFIUSDT", "BIGTIMEUSDT", "1000BONKUSDT", "GALAUSDT", "XVGUSDT", "SPXUSDT", "RUNEUSDT", "LDOUSDT", "PENDLEUSDT",
  "STXUSDT", "MOCAUSDT", "1000RATSUSDT", "ORCAUSDT", "PUFFERUSDT", "AGLDUSDT", "LSKUSDT", "POPCATUSDT", "EIGENUSDT", "BEAMUSDT",
  "EDUUSDT"] as const;
/** Open Swing 4J trades allowed per side (was 5). */
/**
 * Pairs the live Swing 4J engine scans: the first 60 of SWING_UNIVERSE_90 (CORE_29 + 31 by turnover), chosen by Richie
 * on 11 Dec 2026 from the 6-month comparison (60 pairs, cap 10: 6.3/day, +29R, max drawdown 103R before costs).
 * 90 pairs (−196R drawdown) was rolled back the same day.
 */
export const SWING_LIVE_UNIVERSE: readonly string[] = SWING_UNIVERSE_90.slice(0, 60);
export const SWING_MAX_PER_SIDE = 10;
