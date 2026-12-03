import {CRYPTO_SYMBOLS,FOREX_SYMBOLS} from "@/lib/trading/v2/symbol-registry";
import {symbolHue} from "@/lib/trading/v2/market-pulse";

export type Market = "crypto" | "forex";
/** Any Bybit USDT perpetual (e.g. "PEPEUSDT") or one of the chart-only forex pairs. */
export type SymbolKey = string;

/** Metadata only; no speculative market price, return or trade signal. */
export type Instrument = {
  name:string;market:Market;icon:string;color:string;venue:string;
};
export const instruments:Record<string,Instrument> = {
  BTCUSDT:{name:"Bitcoin Perpetual",market:"crypto",icon:"₿",color:"#f59e0b",venue:"Crypto futures"},
  ETHUSDT:{name:"Ethereum Perpetual",market:"crypto",icon:"◆",color:"#818cf8",venue:"Crypto futures"},
  SOLUSDT:{name:"Solana Perpetual",market:"crypto",icon:"≋",color:"#34d399",venue:"Crypto futures"},
  XRPUSDT:{name:"XRP Perpetual",market:"crypto",icon:"X",color:"#bed8e6",venue:"Crypto futures"},
  BNBUSDT:{name:"BNB Perpetual",market:"crypto",icon:"⬡",color:"#e7bd46",venue:"Crypto futures"},
  DOGEUSDT:{name:"Dogecoin Perpetual",market:"crypto",icon:"Ð",color:"#ddaf64",venue:"Crypto futures"},
  ADAUSDT:{name:"Cardano Perpetual",market:"crypto",icon:"₳",color:"#64b6f6",venue:"Crypto futures"},
  AVAXUSDT:{name:"Avalanche Perpetual",market:"crypto",icon:"▲",color:"#f17a8b",venue:"Crypto futures"},
  LINKUSDT:{name:"Chainlink Perpetual",market:"crypto",icon:"⬡",color:"#78a9fa",venue:"Crypto futures"},
  SUIUSDT:{name:"Sui Perpetual",market:"crypto",icon:"◈",color:"#5fc4f6",venue:"Crypto futures"},
  LTCUSDT:{name:"Litecoin Perpetual",market:"crypto",icon:"Ł",color:"#a4bace",venue:"Crypto futures"},
  DOTUSDT:{name:"Polkadot Perpetual",market:"crypto",icon:"●",color:"#f779bc",venue:"Crypto futures"},
  XAUUSD:{name:"Gold / US Dollar",market:"forex",icon:"◈",color:"#eab308",venue:"OANDA (chart)"},
  EURUSD:{name:"Euro / US Dollar",market:"forex",icon:"€",color:"#3b82f6",venue:"OANDA (chart)"},
  GBPUSD:{name:"Pound / US Dollar",market:"forex",icon:"£",color:"#a78bfa",venue:"OANDA (chart)"},
};
export const order:SymbolKey[]=[...CRYPTO_SYMBOLS,"XAUUSD","EURUSD","GBPUSD"];

export function isForex(id:string):boolean { return (FOREX_SYMBOLS as readonly string[]).includes(id); }
/** Metadata for any symbol: curated entry when we have one, otherwise derived from the ticker. */
export function getInstrument(id:SymbolKey):Instrument {
  const known=instruments[id];
  if(known)return known;
  const base=id.endsWith("USDT")?id.slice(0,-4):id;
  return {name:`${base} Perpetual`,market:isForex(id)?"forex":"crypto",icon:base.replace(/^1000+/,"").slice(0,1),
    color:`hsl(${symbolHue(base)} 70% 64%)`,venue:"Crypto futures"};
}
export const timeframes=["1m","3m","5m","15m","1h","4h","1d"] as const;
export const panel="rounded-xl border border-[var(--ha-line)] bg-[var(--ha-surface)]";
export function number(value:number):string {
  return value.toLocaleString("en-US",{
    minimumFractionDigits:value<10?5:2,maximumFractionDigits:value<10?5:2,
  });
}
