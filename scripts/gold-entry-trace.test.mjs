import test from "node:test";import assert from "node:assert/strict";
import {createGoldEntryTrace,openingObservation} from "../lib/market-data/gold-entry-trace.mjs";
import {createGoldTrialRuntime} from "../lib/trading/v2/gold-trial-runtime.mjs";
const at=Date.parse("2026-12-07T13:00:00Z"),MIN=60000;
const tick=(dt,bid=2000,patch={})=>({symbol:"XAUUSD",timestamp:new Date(at+dt).toISOString(),bid,ask:bid+.4,stale:false,...patch});
const preceding={start:at-MIN,end:at};
const candidate={at,strategy:"1m/h1_pullback_reclaim/ny_utc/extended",side:"LONG",risk:10};
const entry={status:"shadow",simulated:true,entry:2000.45,stop:1990.45,target:2030.45,expiresAt:at+2*MIN};
const open=()=>openingObservation(tick(1000),at+1000,preceding);
test("opening observation requires fresh next-minute tick and correct timestamps",()=>{
 assert.ok(open());assert.equal(openingObservation(tick(-1000),at,preceding),null);
 assert.equal(openingObservation(tick(6000),at+6000,preceding),null);
 assert.equal(openingObservation(tick(1000,2000,{stale:true}),at+1000,preceding),null);
});
test("trace excludes pre-entry and following-minute extrema",()=>{
 const t=createGoldEntryTrace(open(),at);let bar;
 for(let i=6000;i<=56000;i+=5000)t.ingest(tick(i,i===21000?2010:2001),at+i);
 bar=t.ingest(tick(61000,1900),at+61000);
 assert.equal(bar.bid.open,2000);assert.equal(bar.bid.high,2010);assert.equal(bar.bid.low,2000);assert.equal(bar.end,at+MIN);assert.equal(t.status().fault,false);
});
test("trace invalidated on discontinuity or stale input",()=>{
 for(const [dt,patch] of [[12000,{}],[6000,{stale:true}],[0,{}]]){
 const t=createGoldEntryTrace(open(),at);assert.equal(t.ingest(tick(dt,2000,patch),at+dt),null);assert.equal(t.status().fault,true);
 }
});
function rig(enabled=true,recovered=null){
 const rows=[];let gateCalls=0;
 const runtime=createGoldTrialRuntime({enabled,entry:(_c,_q,g,active)=>!g.allowed||active?{status:"blocked",reason:"Gate or exposure blocked"}:entry,calendar:()=>{gateCalls++;return {allowed:true}},readOpen:()=>recovered,save:p=>rows.push(p)});
 return {runtime,rows,gateCalls:()=>gateCalls};
}
test("disabled runtime observes boundary but never creates position",()=>{
 const r=rig(false);assert.deepEqual(r.runtime.candidate(candidate,preceding,tick(1000),at+1000),{openingObserved:true,status:"BLOCKED",reason:"PUBLISHING_DISABLED"});assert.equal(r.rows.length,0);assert.equal(r.gateCalls(),0);
});
test("runtime opens simulated position once, settles actual post-entry trace with stop-first",()=>{
 const r=rig();assert.equal(r.runtime.candidate(candidate,preceding,tick(1000),at+1000).status,"OPEN");
 assert.equal(r.runtime.candidate(candidate,preceding,tick(1000),at+1000).status,"BLOCKED");
 for(let i=6000;i<=56000;i+=5000)r.runtime.onTick(tick(i,i===21000?2035:i===26000?1980:2001),at+i,null);
 r.runtime.onTick(tick(61000),at+61000,{start:at,end:at+MIN});
 assert.equal(r.rows.at(-1).status,"STOPPED");assert.equal(r.runtime.status().active,false);
});
test("restart and interrupted trace are indeterminate, never fabricated PnL",()=>{
 const r=rig();r.runtime.candidate(candidate,preceding,tick(1000),at+1000);const recovered=rig(true,r.rows[0]);
 assert.equal(recovered.rows[0].status,"INDETERMINATE");assert.equal(recovered.rows[0].netR,null);
 r.runtime.onTick(tick(20000),at+20000,null);assert.equal(r.rows.at(-1).status,"INDETERMINATE");assert.equal(r.rows.at(-1).netR,null);
});
