import test from "node:test";import assert from "node:assert/strict";
import {createGoldDailyWarmup} from "../lib/market-data/gold-daily-warmup.mjs";
import {GoldForwardAdapter} from "../lib/trading/v2/gold-forward-adapter.ts";
const MIN=60000,DAY=1440*MIN,start=Date.parse("2026-11-02T00:00:00Z");
const candle=(at,active=true)=>{const bid={open:2000,high:active?2002:2000,low:2000,close:active?2001:2000},shift=x=>Object.fromEntries(Object.entries(bid).map(([k,v])=>[k,v+x]));return {symbol:"XAUUSD",source:"biquote",quality:"observed-contiguous",start:at,end:at+MIN,tickCount:10,bid,ask:shift(.4),mid:shift(.2)};};
function feed(engine,n,offset=0,active=true){
 let emitted=[];
 for(let i=0;i<n;i++){const b=candle(start+(offset+i)*MIN,active);emitted.push(...engine.push(b,b.end));}
 return emitted;
}
test("minimum daily coverage accepted only after actual day closure",()=>{
 const e=createGoldDailyWarmup();assert.equal(feed(e,1080).length,0);assert.equal(e.status().observedMinutes,1080);
 const next=candle(start+DAY);const rows=e.push(next,next.end);
 assert.equal(rows.length,1);assert.equal(rows[0].at,start+DAY);assert.ok(Math.abs(rows[0].high-2002.2)<1e-8);
 assert.equal(e.status().accepted,1);
});
test("incomplete or entirely flat day never becomes daily history",()=>{
 for(const [count,active] of [[1079,true],[1440,false]]){
  const e=createGoldDailyWarmup();assert.equal(feed(e,count,0,active).length,0);
  const next=candle(start+DAY);assert.deepEqual(e.push(next,next.end),[]);assert.equal(e.status().rejected,1);
 }
});
test("complete day closes at midnight exactly once; reject duplicate/future bars",()=>{
 const e=createGoldDailyWarmup();const rows=feed(e,1440);assert.equal(rows.length,1);
 const next=candle(start+DAY);assert.deepEqual(e.push(next,next.end),[]);assert.throws(()=>e.push(next,next.end));
 const future=candle(start+DAY+MIN);assert.throws(()=>e.push(future,future.start));
});
test("forward adapter now accumulates daily history without claiming warmed indicators",()=>{
 const e=new GoldForwardAdapter();feed(e,1440);
 const s=e.status();assert.equal(s.d1Bars,1);assert.equal(s.h1Bars,24);assert.equal(s.h4Bars,6);assert.equal(s.h4Ready,false);assert.equal(s.h4ExpansionWarmupCountMet,false);
});
