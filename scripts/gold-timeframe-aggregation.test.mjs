import test from "node:test";
import assert from "node:assert/strict";
import {aggregateGoldBucket,completedGoldBuckets,validateGoldMinute} from "../lib/market-data/gold-timeframe-aggregation.mjs";
const MIN=60000, start=Date.parse("2026-12-07T08:00:00Z");
const candles=(n)=>Array.from({length:n},(_,i)=>{
 const p=4000+i;
 const side=d=>({open:p+d,high:p+d+1,low:p+d-.5,close:p+d+.2});
 return {symbol:"XAUUSD",source:"biquote",quality:"observed-contiguous",start:start+i*MIN,end:start+(i+1)*MIN,tickCount:10,bid:side(0),ask:side(.4),mid:side(.2)};
});
test("M5 aggregation retains separate side OHLC and sums ticks",()=>{
 const b=aggregateGoldBucket(candles(5),5,start+5*MIN);
 assert.equal(b.bid.open,4000);assert.equal(b.bid.high,4005);assert.equal(b.bid.low,3999.5);assert.equal(b.bid.close,4004.2);
 assert.equal(b.tickCount,50);assert.equal(b.end,start+5*MIN);assert.equal(b.minutes,5);
});
test("H1 and H4 share UTC boundary without including future bars",()=>{
 const b=candles(240), end=start+240*MIN;
 assert.deepEqual(completedGoldBuckets(b,end).map(r=>r.minutes),[5,60,240]);
 assert.equal(completedGoldBuckets(b,end-1).length,0);
 assert.equal(aggregateGoldBucket(b,240,end).bid.open,4000);
});
test("missing, duplicate and out-of-order minutes do not aggregate",()=>{
 const b=candles(5);assert.equal(aggregateGoldBucket(b.slice(1),5,start+5*MIN),null);
 const dup=[...b];dup[2]=dup[1];assert.equal(aggregateGoldBucket(dup,5,start+5*MIN),null);
 const out=[...b];[out[2],out[3]]=[out[3],out[2]];assert.equal(aggregateGoldBucket(out,5,start+5*MIN),null);
});
test("misaligned and open buckets are rejected",()=>{
 assert.equal(aggregateGoldBucket(candles(6).slice(1),5,start+6*MIN),null);
 assert.equal(aggregateGoldBucket(candles(5),5,start+5*MIN-1),null);
});
test("wrong symbol, source, quality and malformed quote fail closed",()=>{
 const [b]=candles(1);
 for(const patch of [{symbol:"XAUUSDT"},{source:"unknown"},{quality:"partial"},{tickCount:0},{ask:{...b.ask,open:3999}},{mid:{...b.mid,close:4000.1}}]){
  assert.throws(()=>validateGoldMinute({...b,...patch}));
 }
});
test("partial H4 with a missing minute cannot produce H4 even when M5 is valid",()=>{
 const b=candles(240);b.splice(100,1);
 assert.deepEqual(completedGoldBuckets(b,start+240*MIN).map(x=>x.minutes),[5,60]);
});
