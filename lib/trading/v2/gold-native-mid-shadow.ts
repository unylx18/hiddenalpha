// Native midpoint history is an explicitly separate research input.
// Never synthesize bid/ask or import these bars into the paired-candle collector.
import {goldCandidates,type GoldBar,type GoldFrame} from "./gold-shadow.ts";
const MIN=60000;
const intervals={60:"1h",240:"4h",1440:"1d"} as const;
export const NATIVE_MID_MODEL="gold-native-mid-shadow-v1";
export type NativeMidHistory={model:typeof NATIVE_MID_MODEL;checkedAt:number;frames:Record<GoldFrame,GoldBar[]>};
const num=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x)&&x>0;
export function parseNativeGoldHistory(data:unknown,frame:GoldFrame,asOf:number):GoldBar[]{
 if(!Number.isSafeInteger(asOf)||!data||typeof data!=="object")throw Error("Invalid native history");
 const x=data as Record<string,unknown>;
 if(x.symbol!=="XAUUSD"||x.interval!==intervals[frame]||!Array.isArray(x.bars)||!x.bars.length||x.bars.length>1000)throw Error("Invalid native history identity");
 const seen=new Set<number>(),out:GoldBar[]=[];
 for(const b of x.bars){
  if(!b||typeof b.openTime!=="string"||!/(?:Z|[+-]\d{2}:\d{2})$/i.test(b.openTime)||typeof b.isOpen!=="boolean")throw Error("Invalid native timestamp");
  const start=Date.parse(b.openTime),at=start+frame*MIN;
  if(!Number.isSafeInteger(start)||start<0||start%(frame*MIN)!==0||seen.has(start)||start>asOf)throw Error("Unaligned or duplicate native bar");
  seen.add(start);
  if(![b.open,b.high,b.low,b.close].every(num)||b.low>Math.min(b.open,b.close)||b.high<Math.max(b.open,b.close))throw Error("Invalid native OHLC");
  if(b.isOpen)continue;
  if(at>asOf)throw Error("Future closed native candle");
  if(b.high===b.low)continue; // same active-bar requirement as frozen research
  out.push({at,open:b.open,high:b.high,low:b.low,close:b.close});
 }
 return out.sort((a,b)=>a.at-b.at);
}
export async function loadNativeGoldHistory(now=Date.now(),fetcher=fetch):Promise<NativeMidHistory>{
 const pairs=await Promise.all(([60,240,1440] as const).map(async frame=>{
  const r=await fetcher("https://biquote.io/api/XAUUSD/ohlc?interval="+intervals[frame]+"&limit=500",{headers:{Accept:"application/json"},signal:AbortSignal.timeout(7000),cache:"no-store"});
  if(!r.ok)throw Error("Native history request failed");
  const raw=await r.text();if(raw.length>2000000)throw Error("Native history response too large");
  return [frame,parseNativeGoldHistory(JSON.parse(raw),frame,now)] as const;
 }));
 return {model:NATIVE_MID_MODEL,checkedAt:now,frames:Object.fromEntries(pairs) as Record<GoldFrame,GoldBar[]>};
}
export function nativeGoldReadiness(history:NativeMidHistory,now:number){
 const counts={h1:history.frames[60].length,h4:history.frames[240].length,d1:history.frames[1440].length};
 const latest=(frame:GoldFrame)=>history.frames[frame].at(-1)?.at??null;
 const last={h1:latest(60),h4:latest(240),d1:latest(1440)};
 const fresh=history.checkedAt<=now&&now-history.checkedAt<=15*MIN;
 // A provider daily bar may not have the research session's coverage.
 // Report history counts, not equivalence, entry approval, or a proven edge.
 return {model:NATIVE_MID_MODEL,checkedAt:new Date(history.checkedAt).toISOString(),counts,last,fresh,
  h1CountMet:counts.h1>=53&&counts.h4>=53,
  h4PullbackCountMet:counts.h4>=53&&counts.d1>=53,
  h4ExpansionCountMet:counts.h4>=74&&counts.d1>=53,
  pairedEquivalent:false,publishing:false};
}
// Use native history strictly BEFORE the actual observed decision bar. The
// current decision must be a fully observed paired-source aggregate. All
// candidates are experimental and never passed to the original live publisher.
export function nativeGoldShadowAt(history:NativeMidHistory,decision:GoldBar,frame:60|240,asOf:number){
 if(!Number.isSafeInteger(asOf)||decision.at!==asOf||asOf%(frame*MIN)!==0||history.checkedAt>asOf||asOf-history.checkedAt>15*MIN)return [];
 const frames={60:history.frames[60].filter(x=>x.at<asOf),240:history.frames[240].filter(x=>x.at<asOf),1440:history.frames[1440].filter(x=>x.at<asOf)};
 frames[frame].push(decision);
 return goldCandidates(frames,asOf).filter(c=>c.at===asOf&&c.strategy.startsWith(frame+"m/")).map(candidate=>({model:NATIVE_MID_MODEL,source:"native-mid-history+paired-live",candidate,publishing:false as const}));
}

// Paper-trial variant: a provider-confirmed closed H1/H4 bar is the decision,
// not a reconstructed paired candle. Entry is at the first eligible *future*
// observed M1 boundary, at most three minutes after the decision. No backfill.
export const NATIVE_PAPER_MODEL="gold-native-mid-paper-v1" as const;
export function nativePaperCandidates(history:NativeMidHistory,now:number){
 if(!Number.isSafeInteger(now)||history.checkedAt>now||now-history.checkedAt>3*MIN)return [];
 const ready=nativeGoldReadiness(history,now);
 const boundary=Math.floor(now/(60*MIN))*60*MIN;
 if(now-boundary>2*MIN)return [];
 const out=goldCandidates(history.frames,boundary).filter(c=>c.at===boundary&&(
  c.strategy==="60m/wide_pullback"?ready.h1CountMet:
  c.strategy==="240m/wide_pullback"?ready.h4PullbackCountMet:ready.h4ExpansionCountMet));
 return out.map(c=>({...c,decisionAt:c.at,model:NATIVE_PAPER_MODEL}));
}
export function nativePaperEntryCandidate(c:ReturnType<typeof nativePaperCandidates>[number],minuteClose:number){
 if(!Number.isSafeInteger(minuteClose)||minuteClose%MIN!==0||minuteClose<=c.decisionAt||minuteClose>c.decisionAt+3*MIN)return null;
 return {...c,at:minuteClose};
}
