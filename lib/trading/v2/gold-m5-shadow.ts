/** Frozen V12 diagnostic strategy; XAUUSD, shadow only. All timestamps UTC ms. */
const MIN=60_000;
export const GOLD_M5_STRATEGY='5m/trend_two_bar_rejection/ny_utc/extended' as const;
export type OHLC={open:number;high:number;low:number;close:number};
export type M1Pair={at:number;bid:OHLC;ask:OHLC}; // at is opening time; pass completed minutes only
export type M5Candidate={strategy:typeof GOLD_M5_STRATEGY;at:number;side:'LONG'|'SHORT';risk:number;rr:3;holdMinutes:240};
type Bar=OHLC&{at:number};
type Feature=Bar&{atr:number;ema20:number;ema50:number;up:boolean;dn:boolean;contiguous:boolean};
class Features {
  private rows:Feature[]=[]; private count=0; private atr=NaN; private e20=NaN; private e50=NaN;
  private n:number; constructor(n:number){this.n=n;}
  push(b:Bar):Feature {
    const p=this.rows.at(-1), prev3=this.rows.at(-3); const i=this.count++;
    const tr=p?Math.max(b.high-b.low,Math.abs(b.high-p.close),Math.abs(b.low-p.close)):b.high-b.low;
    this.atr=i===0?tr:this.atr*(13/14)+tr/14;
    this.e20=i===0?b.close:this.e20*(19/21)+b.close*(2/21);
    this.e50=i===0?b.close:this.e50*(49/51)+b.close*(2/51);
    const atr=i>=13?this.atr:NaN,ema20=i>=19?this.e20:NaN,ema50=i>=49?this.e50:NaN;
    const up=b.close>ema20&&ema20>ema50&&ema20>(prev3?.ema20??NaN),dn=b.close<ema20&&ema20<ema50&&ema20<(prev3?.ema20??NaN);
    const contiguous=this.rows.length>=3&&this.rows.slice(-3).every((r,j)=>b.at-r.at===(3-j)*this.n*MIN);
    const f={...b,atr,ema20,ema50,up,dn,contiguous};this.rows.push(f);if(this.rows.length>3)this.rows.shift();return f;
  }
}
class Aggregate {
  private current:(Bar&{count:number;active:boolean})|null=null;
  private n:number; constructor(n:number){this.n=n;}
  push(b:Bar,active:boolean):Bar|null {
    const end=(Math.floor((b.at-MIN)/(this.n*MIN))+1)*this.n*MIN;
    if(!this.current||this.current.at!==end)this.current={...b,at:end,count:1,active};
    else {const c=this.current;c.high=Math.max(c.high,b.high);c.low=Math.min(c.low,b.low);c.close=b.close;c.count++;c.active ||= active;}
    if(b.at!==end)return null;
    const c=this.current;this.current=null;
    if(c.count!==this.n||!c.active)return null;
    return {at:c.at,open:c.open,high:c.high,low:c.low,close:c.close};
  }
}
function valid(b:OHLC){return [b.open,b.high,b.low,b.close].every(Number.isFinite)&&b.low>0&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close);}
/** Incremental causal processor. Feed all matched historical minutes in ascending order, including flat bars.
 * Never pass incomplete candles. Missing minutes invalidate the corresponding H1/H4 bucket.
 * Midpoint extrema are approximate as in V12, not synchronized tick extrema. */
export class GoldM5Shadow {
  private last=-Infinity; private m5=new Features(5);private a5=new Aggregate(5);private previous:Feature|null=null;private h1=new Features(60);private h4=new Features(240);
  private a1=new Aggregate(60);private a4=new Aggregate(240);private f1:Feature|null=null;private f4:Feature|null=null;
  private spreads:number[]=[];
  push(q:M1Pair,asOf:number):M5Candidate|null {
    if(!Number.isSafeInteger(q.at)||q.at%MIN!==0||!Number.isFinite(asOf)||q.at+MIN>asOf||q.at<=this.last||!valid(q.bid)||!valid(q.ask)||q.ask.open<q.bid.open||q.ask.close<q.bid.close)throw Error('Invalid, incomplete or non-monotonic paired minute');
    this.last=q.at;
    const {bid:b,ask:a}=q,at=q.at+MIN,bar={at,open:(b.open+a.open)/2,high:(b.high+a.high)/2,low:(b.low+a.low)/2,close:(b.close+a.close)/2};
    const active=b.high!==b.low||a.high!==a.low;
    this.spreads.push(a.open-b.open);if(this.spreads.length>60)this.spreads.shift();
    const h1=this.a1.push(bar,active),h4=this.a4.push(bar,active);if(h1)this.f1=this.h1.push(h1);if(h4)this.f4=this.h4.push(h4);
    const b5=this.a5.push(bar,active);if(!b5)return null;
    const x=this.m5.push(b5),p=this.previous,u=this.f1,v=this.f4,minute=(at/MIN)%1440;this.previous=x;
    if(minute<780||minute>=1080||!x.contiguous||!(x.atr>0)||!u||!(u.atr>0)||!v||at-u.at>59*MIN||at-v.at>239*MIN||this.spreads.length!==60)return null;
    const body=(x.close-x.open)/x.atr;
    const l=!!p&&v.up&&u.up&&p.close<p.ema20&&x.close>x.ema20&&x.close>p.high&&body>.35;
    const s=!!p&&v.dn&&u.dn&&p.close>p.ema20&&x.close<x.ema20&&x.close<p.low&&body<-.35;
    if(l===s)return null;
    // V12 spread is rolling 60 observed opening spreads ending on minute immediately before decision.
    // Its pandas reindex also requires an actual row at decision time; shadowEntry enforces exact quote.
    const sp=[...this.spreads].sort((a,b)=>a-b),median=(sp[29]+sp[30])/2;if(!(median>0))return null;
    return {strategy:GOLD_M5_STRATEGY,at,side:l?'LONG':'SHORT',risk:Math.max(2.5*x.atr,.75*u.atr,10*median),rr:3,holdMinutes:240};
  }
}
/** Only simulated entries. A missing/stale quote, calendar or active exposure blocks entry.
 * Calendar protection is an additional forward constraint, not part of the V12 historical P&L. */
export function m5ShadowEntry(c:M5Candidate,q:{at:number;bid:number;ask:number},calendarAllowed:boolean,hasOpenPosition:boolean){
  const blocked=(reason:string)=>({status:'blocked' as const,reason});
  if(!calendarAllowed)return blocked('News calendar not cleared');if(hasOpenPosition)return blocked('Position already open');
  if(c.strategy!==GOLD_M5_STRATEGY||c.rr!==3||c.holdMinutes!==240||!['LONG','SHORT'].includes(c.side)||!Number.isSafeInteger(q.at)||q.at%(5*MIN)!==0||q.at!==c.at||![q.bid,q.ask,c.risk].every(Number.isFinite)||q.bid<=0||q.ask<q.bid||c.risk<=0)return blocked('Invalid or missing exact-minute quote');
  const d=new Date(q.at),m=d.getUTCHours()*60+d.getUTCMinutes();if(d.getUTCDay()===0||d.getUTCDay()===6||m<780||m>=1080)return blocked('Outside fixed 13–18 UTC weekday entry window');
  if((q.ask-q.bid)/c.risk>.15)return blocked('Spread exceeds 15% of initial risk');
  const dir=c.side==='LONG'?1:-1,entry=(dir===1?q.ask:q.bid)+dir*.05;
  const exitAt=Math.min(q.at+240*MIN,Math.floor(q.at/86400000)*86400000+19*60*MIN);
  if(entry-dir*c.risk<=0||entry+dir*3*c.risk<=0)return blocked('Invalid price levels');
  return {status:'shadow' as const,simulated:true as const,entry,stop:entry-dir*c.risk,target:entry+dir*3*c.risk,expiresAt:exitAt,feePerOz:.07};
}
