import test from "node:test";
import assert from "node:assert/strict";
import { publicMarketJson } from "../lib/market-data/bybit-public.ts";
const ok=()=>Response.json({retCode:0,result:{list:[{symbol:"BTCUSDT"}]}});
test("public market transport falls back only on transient server errors",async t=>{
 let calls=0;
 t.mock.method(globalThis,"fetch",async()=>++calls===1?new Response(null,{status:503}):ok());
 const res=await publicMarketJson("/v5/market/tickers?category=linear");
 assert.equal(res.result.list.length,1);assert.equal(calls,2);
});
test("denied and rate limited requests do not switch hosts",async t=>{
 for(const status of [403,429,451]){
  let calls=0;const mock=t.mock.method(globalThis,"fetch",async()=>{calls++;return new Response(null,{status});});
  await assert.rejects(publicMarketJson("/v5/market/tickers"),new RegExp(String(status)));
  assert.equal(calls,1);mock.mock.restore();
 }
});
test("invalid empty payload fails rather than returning fabricated prices",async t=>{
 t.mock.method(globalThis,"fetch",async()=>Response.json({retCode:0,result:{}}));
 await assert.rejects(publicMarketJson("/v5/market/tickers"),/missing list/);
});
