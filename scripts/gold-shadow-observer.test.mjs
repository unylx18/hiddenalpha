import test from "node:test";import assert from "node:assert/strict";
import {createGoldObserver} from "../lib/trading/v2/gold-shadow-observer.mjs";
const bars=Array.from({length:6},(_,i)=>({start:i*60000,end:(i+1)*60000}));
function rig(){
 let rows=bars.slice(0,3), records=[], pushes=[];
 const observer=createGoldObserver({adapter:{push:(b)=>{pushes.push(b.start);return [{strategy:"test",at:b.end,side:"LONG"}]},status:()=>({h4Ready:false})},readAfter:(cursor,limit)=>rows.filter(b=>b.start>cursor).slice(0,limit),recordBlocked:x=>records.push(x),maxBatch:2});
 return {observer,records,pushes,add:b=>rows.push(b)};
}
test("bounded replay discards all historical candidates, observes only new live candles",()=>{
 const r=rig();r.observer.replay(999999);assert.equal(r.observer.status().caughtUp,false);r.add(bars[3]);r.observer.observe(bars[3],999999);assert.equal(r.records.length,0);
 r.observer.replay(999999);assert.equal(r.observer.status().caughtUp,true);assert.equal(r.observer.status().replayed,4);
 r.add(bars[4]);r.observer.observe(bars[4],999999);assert.equal(r.records.length,1);assert.equal(r.records[0].status,"BLOCKED");
 r.observer.observe(bars[4],999999);assert.equal(r.records.length,1);
});
test("replay or storage error halts new decisions",()=>{
 const o=createGoldObserver({adapter:{push(){throw Error("bad data")},status:()=>({})},readAfter:()=>bars.slice(0,1),recordBlocked:()=>assert.fail()});
 o.replay(999999);assert.equal(o.status().caughtUp,false);assert.ok(o.status().fault);
});
