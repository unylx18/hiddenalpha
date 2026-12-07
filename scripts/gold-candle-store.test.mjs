import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {openGoldCandleStore} from "../lib/market-data/gold-candle-store.mjs";
const MIN=60000,start=Date.parse("2026-12-07T08:00:00Z");
function candle(i){
 const p=4000+i,side=d=>({open:p+d,high:p+d+1,low:p+d-.5,close:p+d+.2});
 return {symbol:"XAUUSD",source:"biquote",quality:"observed-contiguous",start:start+i*MIN,end:start+(i+1)*MIN,tickCount:10,bid:side(0),ask:side(.4),mid:side(.2)};
}
test("durable restart, idempotent replay, and atomic aggregation",()=>{
 const dir=mkdtempSync(join(tmpdir(),"ha-gold-"));let store;
 try{
  const path=join(dir,"gold.sqlite");store=openGoldCandleStore(path);
  for(let i=0;i<4;i++)assert.equal(store.persistMinute(candle(i),start+5*MIN).added,true);
  store.close();store=null;store=openGoldCandleStore(path);
  assert.equal(store.count(1),4);assert.deepEqual(store.persistMinute(candle(4),start+5*MIN),{added:true,emitted:[5]});
  assert.equal(store.count(5),1);assert.equal(store.read(5,start).tickCount,50);
  assert.deepEqual(store.persistMinute(candle(4),start+5*MIN),{added:false,emitted:[]});
  assert.throws(()=>store.persistMinute({...candle(4),tickCount:11},start+5*MIN),/Conflicting/);
  assert.equal(store.count(1),5);assert.equal(store.read(1,start+4*MIN).tickCount,10);
 }finally{if(store)store.close();rmSync(dir,{recursive:true,force:true});}
});
test("reject future and late missing bars; no incomplete bucket persistence",()=>{
 const s=openGoldCandleStore(":memory:");
 try{
  assert.throws(()=>s.persistMinute(candle(0),start),/Incomplete/);
  s.persistMinute(candle(0),start+5*MIN);
  for(const i of [2,3,4])s.persistMinute(candle(i),start+5*MIN);
  assert.equal(s.count(5),0);assert.throws(()=>s.persistMinute(candle(1),start+5*MIN),/Out-of-order/);
  assert.equal(s.count(1),4);assert.equal(s.count(5),0);
 }finally{s.close();}
});
