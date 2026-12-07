import test from "node:test";
import assert from "node:assert/strict";
import {GoldForwardAdapter,gatedGoldEntry} from "../lib/trading/v2/gold-forward-adapter.ts";
import {shadowEntry,goldCandidates} from "../lib/trading/v2/gold-shadow.ts";
const MIN=60000,at=Date.parse("2026-12-07T13:00:00Z");
const b=(start)=>({start,end:start+MIN,symbol:"XAUUSD",source:"biquote",quality:"observed-contiguous",tickCount:120,bid:{open:2000,high:2001,low:1999,close:2000.2},ask:{open:2000.4,high:2001.4,low:1999.4,close:2000.6},mid:{open:2000.2,high:2001.2,low:1999.2,close:2000.4}});
const candidate={strategy:"1m/h1_pullback_reclaim/ny_utc/extended",side:"LONG",at,risk:10,rr:3,holdMinutes:240};
const quote={symbol:"XAUUSD",timestamp:at+1000,receivedAt:at+1200,bid:2000,ask:2000.4,stale:false};
const calendar={verified:true,allowed:true,checkedAt:at-1000,validUntil:at+60000};
test("opening quote and verified calendar gate preserves frozen entry arithmetic",()=>{
 const r=gatedGoldEntry(candidate,quote,calendar,false,at+1200);assert.equal(r.status,"shadow");assert.ok(Math.abs(r.entry-2000.45)<1e-9);assert.equal(r.target-r.entry,30);
});
test("reject previous minute, delayed, fake or stale quote and calendar uncertainty",()=>{
 for(const q of [{...quote,timestamp:at-1},{...quote,timestamp:at+6000},{...quote,stale:true},{...quote,symbol:"XAUUSDT"},{...quote,receivedAt:at+2000}])assert.equal(gatedGoldEntry(candidate,q,calendar,false,at+1200).status,"blocked");
 for(const cal of [{...calendar,verified:false},{...calendar,allowed:false},{...calendar,validUntil:at},{...calendar,checkedAt:at-600000}])assert.equal(gatedGoldEntry(candidate,quote,cal,false,at+1200).status,"blocked");
 assert.equal(gatedGoldEntry(candidate,quote,calendar,true,at+1200).status,"blocked");
 assert.equal(gatedGoldEntry(candidate,quote,calendar,false,at+6000).status,"blocked");
});
test("complete UTC H1 H4 warmup and missing D1 do not produce premature signals",()=>{
 const e=new GoldForwardAdapter();const start=Date.parse("2026-12-07T08:00:00Z");
 for(let i=0;i<240;i++)assert.deepEqual(e.push(b(start+i*MIN),start+(i+1)*MIN),[]);
 const s=e.status();assert.equal(s.h1Bars,4);assert.equal(s.h4Bars,1);assert.equal(s.h4Ready,false);assert.equal(s.m1m5WarmupCountMet,false);
 assert.throws(()=>e.push(b(start+239*MIN),start+240*MIN));
});
test("incomplete H1 or H4 is not counted",()=>{
 const e=new GoldForwardAdapter();const start=Date.parse("2026-12-07T08:00:00Z");
 for(let i=0;i<240;i++)if(i!==10)e.push(b(start+i*MIN),start+(i+1)*MIN);
 assert.equal(e.status().h1Bars,3);assert.equal(e.status().h4Bars,0);
});
test("H1 V5 entry keeps 2R, exact boundary and guard",()=>{
 const c={strategy:"60m/wide_pullback",at,side:"SHORT",risk:10,rr:2};
 const r=shadowEntry(c,{at,bid:2000,ask:2000.4},true,false);
 assert.equal(r.status,"shadow");assert.equal(r.entry-r.target,20);assert.equal(r.stop-r.entry,10);
 assert.equal(shadowEntry(c,{at:at+MIN,bid:2000,ask:2000.4},true,false).status,"blocked");
 assert.deepEqual(goldCandidates({60:[],240:[],1440:[]},at),[]);
});
