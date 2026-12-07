// Gold-only simulated lifecycle. A missing observation never becomes a fabricated win/loss.
import {validateGoldMinute} from "../../market-data/gold-timeframe-aggregation.mjs";
const MIN=60000,SLIP=.05,FEE=.07;
const STRATEGIES=new Set(["1m/h1_pullback_reclaim/ny_utc/extended","5m/trend_two_bar_rejection/ny_utc/extended","60m/wide_pullback","240m/wide_pullback","240m/vol_expansion"]);
export function goldTrialPosition(candidate,entry,now){
  const {strategy,at,side,risk}=candidate;
  const rr=strategy.startsWith("1m/")||strategy.startsWith("5m/")?3:2;
  const dir=side==="LONG"?1:side==="SHORT"?-1:0;
  if(!STRATEGIES.has(strategy)||!dir||!Number.isSafeInteger(at)||at%MIN!==0||!Number.isSafeInteger(now)||now<at||now>at+5000||entry.status!=="shadow"||entry.simulated!==true||![risk,entry.entry,entry.stop,entry.target].every(v=>Number.isFinite(v)&&v>0)||Math.abs(dir*(entry.entry-entry.stop)-risk)>1e-8||Math.abs(dir*(entry.target-entry.entry)-rr*risk)>1e-8||!Number.isSafeInteger(entry.expiresAt)||entry.expiresAt<=at||entry.expiresAt%MIN!==0)throw Error("Invalid trial position");
  const model=candidate.model??"gold-forward-conservative-v1",decisionAt=candidate.decisionAt??at;
  if(model==="gold-native-mid-paper-v1"){
    const frame=strategy.startsWith("60m/")?60:strategy.startsWith("240m/")?240:0;
    if(!frame||!Number.isSafeInteger(decisionAt)||decisionAt%(frame*MIN)!==0||at<=decisionAt||at-decisionAt>3*MIN)throw Error("Invalid native paper decision");
  }else if(model!=="gold-forward-conservative-v1"||decisionAt!==at)throw Error("Unknown trial model");
  return {id:strategy+":"+at,symbol:"XAUUSD",strategy,side,at,entry:entry.entry,stop:entry.stop,target:entry.target,risk,rr,expiresAt:entry.expiresAt,status:"OPEN",lastEnd:at,simulated:true,openedAt:now,model,decisionAt};
}
function terminal(p,status,at,reason,price=null){
  const dir=p.side==="LONG"?1:-1;
  return {...p,status,closedAt:at,reason,exit:price,netR:price===null?null:(dir*(price-p.entry)-FEE)/p.risk};
}
// Exit uses executable side (long bid / short ask); ambiguous SL+TP is SL-first.
// Gap invalidates observation, including across weekend/restart. Expiry uses first eligible
// observed opening price after the last fully processed minute; no retrospective fill.
export function advanceGoldTrial(p,bar,asOf){
  if(p.status!=="OPEN")return p;
  validateGoldMinute(bar);
  if(!Number.isSafeInteger(asOf)||bar.end>asOf)throw Error("Incomplete lifecycle candle");
  if(bar.start<p.lastEnd)return p;
  if(bar.start!==p.lastEnd)return terminal(p,"INDETERMINATE",p.lastEnd,"Missing continuous observations");
  if(bar.start===p.at)return {...p,lastEnd:bar.end,entryMinuteUnresolved:true};
  // The entry tick was observed a few seconds after the minute boundary. OHLC of
  // that whole minute includes possible pre-entry extrema, so don't claim an outcome
  // unless a dedicated post-entry tick trace is available.
  if(p.entryMinuteUnresolved)return terminal(p,"INDETERMINATE",p.lastEnd,"Entry minute not reconstructed from post-entry ticks");
  const long=p.side==="LONG",dir=long?1:-1,q=long?bar.bid:bar.ask;
  if(bar.start>=p.expiresAt)return terminal(p,"EXPIRED",bar.start,"Time limit",q.open-dir*SLIP);
  const stop=long?q.low<=p.stop:q.high>=p.stop, target=long?q.high>=p.target:q.low<=p.target;
  if(stop)return terminal(p,"STOPPED",bar.end,target?"Both levels touched; stop first":"Stop touched",(long?Math.min(q.open,p.stop):Math.max(q.open,p.stop))-dir*SLIP);
  if(target)return terminal(p,"TARGET",bar.end,"Target touched",p.target-dir*SLIP);
  return {...p,lastEnd:bar.end};
}
// Process the entry minute from the actual entry-time tick onward. This is a
// separate explicit contract; callers must supply validated observed OHLC, not an ordinary candle.
export function advanceGoldEntryMinute(p,bar,asOf,{postEntryOnly=false}={}){
  if(!postEntryOnly||p.status!=="OPEN"||p.lastEnd!==p.at||bar.start!==p.at)throw Error("Missing post-entry observation");
  validateGoldMinute(bar);
  if(!Number.isSafeInteger(asOf)||bar.end>asOf)throw Error("Incomplete entry minute");
  const long=p.side==="LONG",dir=long?1:-1,q=long?bar.bid:bar.ask;
  const stop=long?q.low<=p.stop:q.high>=p.stop,target=long?q.high>=p.target:q.low<=p.target;
  if(stop)return terminal(p,"STOPPED",bar.end,target?"Both levels touched; stop first":"Stop touched",(long?Math.min(q.open,p.stop):Math.max(q.open,p.stop))-dir*SLIP);
  if(target)return terminal(p,"TARGET",bar.end,"Target touched",p.target-dir*SLIP);
  return {...p,lastEnd:bar.end,entryMinuteUnresolved:false};
}
export function invalidateGoldTrial(p,reason="Collector continuity lost"){
  return p.status==="OPEN"?terminal(p,"INDETERMINATE",p.lastEnd,reason):p;
}
