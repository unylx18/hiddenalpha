import test from "node:test";
import assert from "node:assert/strict";
import {goldTrialPosition,advanceGoldTrial,advanceGoldEntryMinute,invalidateGoldTrial} from "../lib/trading/v2/gold-trial-lifecycle.mjs";
const MIN=60000,at=Date.parse("2026-12-07T13:00:00Z");
const c={strategy:"1m/h1_pullback_reclaim/ny_utc/extended",side:"LONG",at,risk:10};
const entry={status:"shadow",simulated:true,entry:2000,stop:1990,target:2030,expiresAt:at+2*MIN};
const make=(side="LONG")=>goldTrialPosition({...c,side},side==="LONG"?entry:{...entry,stop:2010,target:1970},at+1000);
function bar(start,{open=2000,high=2005,low=1995,close=2001}={}){
 const o={open,high,low,close},offset=d=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,v+d]));
 return {symbol:"XAUUSD",source:"biquote",quality:"observed-contiguous",start,end:start+MIN,tickCount:10,bid:o,ask:offset(.4),mid:offset(.2)};
}
const first=p=>advanceGoldEntryMinute(p,bar(at),at+MIN,{postEntryOnly:true});
test("only validated simulated position with matching risk and RR",()=>{
 assert.equal(make().id,c.strategy+":"+at);
 assert.throws(()=>goldTrialPosition(c,{...entry,target:2020},at+1000));
 assert.throws(()=>goldTrialPosition(c,entry,at+6000));
 assert.throws(()=>goldTrialPosition(c,{...entry,simulated:false},at));
});
test("long uses bid, short uses ask, both touched stop-first",()=>{
 const a=advanceGoldTrial(first(make()),bar(at+MIN,{high:2032,low:1980}),at+2*MIN);
 assert.equal(a.status,"STOPPED");assert.equal(a.exit,1989.95);assert.ok(Math.abs(a.netR+1.012)<1e-9);
 const b=advanceGoldTrial(first(make("SHORT")),bar(at+MIN,{high:2005,low:1969}),at+2*MIN);
 assert.equal(b.status,"TARGET");assert.equal(b.exit,1970.05);assert.ok(Math.abs(b.netR-2.988)<1e-9);
});
test("stop gap and expiry use executable open, not favorable retrospective fill",()=>{
 const p=first(make());
 const stop=advanceGoldTrial(p,bar(at+MIN,{open:1980,high:1985,low:1975,close:1982}),at+2*MIN);
 assert.equal(stop.exit,1979.95);
 const q=advanceGoldTrial(p,bar(at+MIN),at+2*MIN);
 const expiry=advanceGoldTrial(q,bar(at+2*MIN),at+3*MIN);
 assert.equal(expiry.status,"EXPIRED");assert.equal(expiry.exit,1999.95);
});
test("missing candle and reconnect are indeterminate without numeric P&L",()=>{
 const p=first(make());
 const q=advanceGoldTrial(p,bar(at+2*MIN),at+3*MIN);
 assert.equal(q.status,"INDETERMINATE");assert.equal(q.netR,null);
 assert.equal(invalidateGoldTrial(p).netR,null);
 assert.deepEqual(advanceGoldTrial(q,bar(at+3*MIN),at+4*MIN),q);
});
test("entry minute requires post-entry observations; missing trace is not a win",()=>{
 assert.throws(()=>advanceGoldEntryMinute(make(),bar(at),at+MIN));
 const p=advanceGoldTrial(make(),bar(at),at+MIN);
 assert.equal(p.entryMinuteUnresolved,true);
 assert.equal(advanceGoldTrial(p,bar(at+MIN),at+2*MIN).status,"INDETERMINATE");
 const q=advanceGoldEntryMinute(make(),bar(at,{high:2035}),at+MIN,{postEntryOnly:true});
 assert.equal(q.status,"TARGET");
});
test("duplicate and incomplete observations cannot alter final ledger",()=>{
 const p=first(make());
 assert.deepEqual(advanceGoldTrial(p,bar(at),at+MIN),p);
 assert.throws(()=>advanceGoldTrial(p,bar(at+MIN),at+MIN));
});

test("native H1 paper position keeps actual entry and original decision distinct",()=>{
 const decisionAt=at,entryAt=at+MIN;
 const n={strategy:"60m/wide_pullback",side:"LONG",at:entryAt,risk:10,decisionAt,model:"gold-native-mid-paper-v1"};
 const e={status:"shadow",simulated:true,entry:2000,stop:1990,target:2020,expiresAt:entryAt+2*MIN};
 const p=goldTrialPosition(n,e,entryAt+1000);
 assert.equal(p.model,n.model);assert.equal(p.decisionAt,decisionAt);assert.equal(p.at,entryAt);
 assert.throws(()=>goldTrialPosition({...n,decisionAt:entryAt},e,entryAt+1000));
 assert.throws(()=>goldTrialPosition({...n,decisionAt:decisionAt-3600000},e,entryAt+1000));
 assert.throws(()=>goldTrialPosition({...n,strategy:"1m/h1_pullback_reclaim/ny_utc/extended"}, {...e,target:2030},entryAt+1000));
});
