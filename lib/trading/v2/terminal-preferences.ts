/** Only view preferences; never cache market prices or user financial records here. */
import {FOREX_SYMBOLS} from "./symbol-registry.ts";
export const TERMINAL_PREFS_KEY="hiddenalpha:v2:terminal-preferences";
export const TERMINAL_TIMEFRAMES=["1m","3m","5m","15m","1h","4h","1d"] as const;
export type TerminalSymbol=string;
const PERP=/^[A-Z0-9]{2,24}USDT$/;
export function isTerminalSymbol(v:string):boolean{return PERP.test(v)||(FOREX_SYMBOLS as readonly string[]).includes(v);}
export type TerminalTimeframe=(typeof TERMINAL_TIMEFRAMES)[number];
export type TerminalPrefs={symbol:TerminalSymbol;timeframe:TerminalTimeframe};
export function parseTerminalPrefs(raw:string|null):TerminalPrefs|null {
  if(!raw||raw.length>300)return null;
  try {
    const value:unknown=JSON.parse(raw);
    if(!value||typeof value!=="object")return null;
    const obj=value as Record<string,unknown>;
    if(typeof obj.symbol!=="string"||typeof obj.timeframe!=="string"||
       !isTerminalSymbol(obj.symbol)||
       !TERMINAL_TIMEFRAMES.some(tf=>tf===obj.timeframe))return null;
    return {symbol:obj.symbol as TerminalSymbol,timeframe:obj.timeframe as TerminalTimeframe};
  }catch{return null;}
}

/** Deep link such as /terminal?symbol=PEPEUSDT&tf=1h (from Radar, Signals, alerts). */
export function decodeTerminalLink(search:string):{symbol:string;timeframe:TerminalTimeframe}|null{
  if(search.length>256)return null;
  const p=new URLSearchParams(search.startsWith("?")?search.slice(1):search);
  const symbol=(p.get("symbol")??"").toUpperCase();
  const tf=(p.get("tf")??p.get("timeframe")??"1h").toLowerCase();
  if(!isTerminalSymbol(symbol))return null;
  return {symbol,timeframe:(TERMINAL_TIMEFRAMES as readonly string[]).includes(tf)?tf as TerminalTimeframe:"1h"};
}
