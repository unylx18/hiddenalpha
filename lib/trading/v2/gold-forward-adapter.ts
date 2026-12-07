// Forward-test adapter, not a live signal publisher. Preserve frozen research midpoint convention.
import {GoldM1Shadow,m1ShadowEntry,type M1Pair,type M1Candidate} from "./gold-m1-shadow.ts";
import {GoldM5Shadow,m5ShadowEntry,type M5Candidate} from "./gold-m5-shadow.ts";
import {goldCandidates,shadowEntry,type GoldBar,type GoldCandidate} from "./gold-shadow.ts";
import {createGoldDailyWarmup} from "../../market-data/gold-daily-warmup.mjs";
import {validateGoldMinute} from "../../market-data/gold-timeframe-aggregation.mjs";

type Minute = Pick<M1Pair,"bid"|"ask"> & {start:number;end:number;symbol:"XAUUSD";source:"biquote";quality:"observed-contiguous";mid:M1Pair["bid"];tickCount:number};
type Candidate = M1Candidate|M5Candidate|GoldCandidate;
type Frame = 60|240;
const MIN=60_000;
const mid=(b:Minute):GoldBar=>({at:b.end,open:(b.bid.open+b.ask.open)/2,high:(b.bid.high+b.ask.high)/2,low:(b.bid.low+b.ask.low)/2,close:(b.bid.close+b.ask.close)/2});
// Only UTC-aligned, complete, active buckets. Do not substitute a provider's native mid bars.
function combine(rows:readonly Minute[],n:Frame):GoldBar|null{
  if(rows.length!==n)return null;
  const first=rows[0].start,last=rows.at(-1)!;
  if(first%(n*MIN)!==0||rows.some((b,i)=>b.start!==first+i*MIN))return null;
  if(!rows.some(b=>b.bid.high!==b.bid.low||b.ask.high!==b.ask.low))return null;
  const bars=rows.map(mid);
  return {at:last.end,open:bars[0].open,high:Math.max(...bars.map(b=>b.high)),low:Math.min(...bars.map(b=>b.low)),close:bars.at(-1)!.close};
}
export class GoldForwardAdapter {
  private m1=new GoldM1Shadow();
  private m5=new GoldM5Shadow();
  private tail:Minute[]=[];
  private frames:{60:GoldBar[];240:GoldBar[];1440:GoldBar[]}={60:[],240:[],1440:[]};
  private last=-Infinity;
  private daily=createGoldDailyWarmup();
  // Counts are necessary warm-up conditions only, not entry authorization.
  status(){const h1=this.frames[60].length,h4=this.frames[240].length,d1=this.frames[1440].length;return {lastClose:Number.isFinite(this.last)?this.last+MIN:null,h1Bars:h1,h4Bars:h4,d1Bars:d1,h1WarmupCountMet:h4>=53&&h1>=53,m1m5WarmupCountMet:h4>=53&&h1>=53,h4Ready:h4>=53&&d1>=53,h4ExpansionWarmupCountMet:h4>=74&&d1>=53,dailyCoverage:this.daily.status()};}
  push(b:Minute,asOf:number):Candidate[]{
    validateGoldMinute(b);
    if(!Number.isSafeInteger(asOf)||b.end>asOf||b.start<=this.last)throw new Error("Invalid forward chronology");
    const pair={at:b.start,bid:b.bid,ask:b.ask};
    const one=this.m1.push(pair,asOf),five=this.m5.push(pair,asOf);
    this.last=b.start;this.tail.push(b);if(this.tail.length>240)this.tail.shift();
    for(const n of [60,240] as const){
      if(b.end%(n*MIN)===0){
        const bar=combine(this.tail.slice(-n),n);
        if(bar)this.frames[n].push(bar);
      }
    }
    this.frames[1440].push(...this.daily.push(b,asOf));
    const out:Candidate[]=[];
    if(one)out.push(one);
    if(five)out.push(five);
    if(b.end%(60*MIN)===0)out.push(...goldCandidates(this.frames,b.end).filter(c=>c.at===b.end));
    return out;
  }
}
// A first tick from the next minute, received within 5s, is the only allowable opening observation.
// The original research uses the next minute's opening quote, not the preceding close.
export function gatedGoldEntry(c:Candidate,opening:{symbol:string;timestamp:number;receivedAt:number;bid:number;ask:number;stale:boolean},calendar:{verified:boolean;allowed:boolean;checkedAt:number;validUntil:number},hasOpenPosition:boolean,now:number){
  const blocked=(reason:string)=>({status:"blocked" as const,reason});
  if(!Number.isSafeInteger(now)||opening.symbol!=="XAUUSD"||opening.stale!==false||![opening.timestamp,opening.receivedAt].every(Number.isSafeInteger)||opening.timestamp<c.at||opening.timestamp>c.at+5000||opening.receivedAt<opening.timestamp-2000||opening.receivedAt>now||now<c.at||now>c.at+5000||now-opening.receivedAt>5000)return blocked("Missing fresh boundary opening quote");
  if(!calendar.verified||!calendar.allowed||!Number.isSafeInteger(calendar.checkedAt)||!Number.isSafeInteger(calendar.validUntil)||calendar.checkedAt>now||now-calendar.checkedAt>300000||calendar.validUntil<now)return blocked("Calendar unavailable or blocked");
  const quote={at:c.at,bid:opening.bid,ask:opening.ask};
  if(c.strategy==="1m/h1_pullback_reclaim/ny_utc/extended")return m1ShadowEntry(c,quote,true,hasOpenPosition);
  if(c.strategy==="5m/trend_two_bar_rejection/ny_utc/extended")return m5ShadowEntry(c,quote,true,hasOpenPosition);
  return shadowEntry(c,quote,true,hasOpenPosition);
}
