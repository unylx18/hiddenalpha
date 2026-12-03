/** Single allowlist shared by terminal, V2 analysis, watchlist and scanner. */
export const CRYPTO_SYMBOLS = [
  "BTCUSDT", "ETHUSDT", "SOLUSDT", "XRPUSDT",
  "BNBUSDT", "DOGEUSDT", "ADAUSDT", "AVAXUSDT",
  "LINKUSDT", "SUIUSDT", "LTCUSDT", "DOTUSDT",
] as const;
export type CryptoSymbol = (typeof CRYPTO_SYMBOLS)[number];
/** Forex pairs (free public candles). XAUUSD stays for old links; gold itself trades as XAUUSDT. */
export const FOREX_SYMBOLS = ["XAUUSD","EURUSD","GBPUSD","USDJPY","AUDUSD","USDCAD","USDCHF","NZDUSD","EURJPY","GBPJPY"] as const;
export type ForexSymbol = (typeof FOREX_SYMBOLS)[number];
export function isCryptoSymbol(value:string):value is CryptoSymbol {
  return CRYPTO_SYMBOLS.some(id=>id===value);
}
