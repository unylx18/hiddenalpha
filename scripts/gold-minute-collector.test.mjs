import test from "node:test";
import assert from "node:assert/strict";
import {createGoldMinuteCollector} from "../lib/market-data/gold-minute-collector.mjs";
const base=Date.parse("2026-12-07T08:00:00Z");
const q=(s,bid=4000,ask=4000.4,more={})=>({symbol:"XAUUSD",timestamp:new Date(base+s*1000).toISOString(),bid,ask,...more});
const put=(c,s,bid=4000,ask=4000.4,more={})=>c.ingest(q(s,bid,ask,more),base+s*1000);
const fill=(c,start,end)=>{const out=[];for(let s=start;s<=end;s+=5){const r=put(c,s,4000+s/1000,4000.4+s/1000);if(r)out.push(r);}return out;};
test("first partial candle discarded; next full candle emitted only after boundary",()=>{
 const c=createGoldMinuteCollector();assert.equal(fill(c,35,115).length,0);
 const r=put(c,120);assert.equal(r.start,base+60000);assert.equal(r.end,base+120000);assert.equal(r.tickCount,12);
 assert.ok(Math.abs(r.bid.open-4000.06)<1e-9);assert.ok(Math.abs(r.bid.close-4000.115)<1e-9);
 assert.equal(r.quality,"observed-contiguous");
});
test("separate bid, ask and simultaneous mid extrema",()=>{
 const c=createGoldMinuteCollector();fill(c,50,60);put(c,65,3999,4002);put(c,70,4001,4001.1);fill(c,75,115);
 const r=put(c,120);assert.equal(r.bid.low,3999);assert.equal(r.ask.high,4002);assert.ok(Math.abs(r.mid.high-4001.05)<1e-9);
});
test("gap drops affected bucket and following partial bucket; never fabricates bars",()=>{
 const c=createGoldMinuteCollector();fill(c,50,80);assert.equal(fill(c,95,120).length,0);
 assert.equal(fill(c,125,180).length,1);assert.ok(c.stats().discontinuities>=1);
});
test("reconnect invalidates the in-flight minute",()=>{
 const c=createGoldMinuteCollector();fill(c,50,80);c.reset();assert.equal(fill(c,85,120).length,0);
 assert.equal(fill(c,125,180).length,1);
});
test("bad quotes and stale timestamps fail closed",()=>{
 const c=createGoldMinuteCollector();fill(c,50,80);put(c,85,4001,4000);fill(c,90,115);
 assert.equal(put(c,120),null);assert.equal(c.stats().rejected,1);
 assert.equal(c.ingest(q(125),base+150000),null);assert.equal(c.stats().rejected,2);
});
test("duplicate and out-of-order quotes",()=>{
 const c=createGoldMinuteCollector();put(c,55);put(c,60);put(c,60);
 assert.equal(c.stats().duplicates,1);put(c,59);assert.equal(c.stats().discontinuities,1);
 assert.equal(fill(c,64,119).length,0);
});
test("no closure from clock alone, no cross-symbol contamination",()=>{
 const c=createGoldMinuteCollector();fill(c,50,115);assert.equal(c.stats().emitted,0);
 assert.equal(put(c,120,4000,4001,{symbol:"XAUUSDT"}),null);
 assert.equal(c.stats().emitted,0);assert.ok(put(c,120));
});
