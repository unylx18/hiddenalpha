// Internal Gold-only aggregation. No synthetic gaps or mixed providers.
const MIN=60_000;
export const GOLD_TIMEFRAMES=Object.freeze([5,60,240]);
const sides=["bid","ask","mid"];
const validPrice=v=>typeof v==="number"&&Number.isFinite(v)&&v>0;
export function validateGoldMinute(bar) {
  if (!bar || bar.symbol!=="XAUUSD" || bar.source!=="biquote" || bar.quality!=="observed-contiguous" || !Number.isSafeInteger(bar.start) || bar.start<0 || bar.start%MIN!==0 || bar.end!==bar.start+MIN || !Number.isSafeInteger(bar.tickCount)||bar.tickCount<2) throw new Error("Invalid M1 candle");
  for(const side of sides){
    const q=bar[side];
    if(!q||![q.open,q.high,q.low,q.close].every(validPrice)||q.low>Math.min(q.open,q.close)||q.high<Math.max(q.open,q.close)) throw new Error("Invalid OHLC");
  }
  for(const k of ["open","high","low","close"]){
    if(bar.ask[k]<bar.bid[k]||bar.mid[k]<bar.bid[k]-1e-9||bar.mid[k]>bar.ask[k]+1e-9) throw new Error("Crossed OHLC");
  }
  for(const k of ["open","close"]) if(Math.abs(bar.mid[k]-(bar.bid[k]+bar.ask[k])/2)>1e-8) throw new Error("Mid mismatch");
  return bar;
}
export function aggregateGoldBucket(bars,minutes,asOf){
  if(!GOLD_TIMEFRAMES.includes(minutes)||!Number.isSafeInteger(asOf))throw new Error("Invalid bucket policy");
  if(!Array.isArray(bars)||bars.length!==minutes)return null;
  const start=bars[0]?.start, duration=minutes*MIN;
  if(!Number.isSafeInteger(start)||start%duration!==0||start+duration>asOf)return null;
  let tickCount=0;
  for(let i=0;i<bars.length;i++){
    const b=validateGoldMinute(bars[i]);
    if(b.start!==start+i*MIN)return null;
    tickCount+=b.tickCount;
  }
  const result={symbol:"XAUUSD",source:"biquote",quality:"observed-contiguous",minutes,start,end:start+duration,tickCount};
  for(const s of sides){
    result[s]={open:bars[0][s].open,high:Math.max(...bars.map(b=>b[s].high)),low:Math.min(...bars.map(b=>b[s].low)),close:bars.at(-1)[s].close};
  }
  return result;
}
// Called on a sorted contiguous tail after a committed M1 close. No aggregation of open buckets.
export function completedGoldBuckets(tail,asOf){
  if(!Array.isArray(tail)||!tail.length)return [];
  const end=tail.at(-1).end;
  return GOLD_TIMEFRAMES.flatMap(minutes=>{
    if(end%(minutes*MIN)!==0||tail.length<minutes)return [];
    const bar=aggregateGoldBucket(tail.slice(-minutes),minutes,asOf);
    return bar?[bar]:[];
  });
}
