import test from "node:test";import assert from "node:assert/strict";
import {goldHeartbeat,runGoldScheduled} from "../lib/market-data/gold-heartbeat.mjs";
const now=Date.parse("2026-12-07T11:12:00Z"),token="a".repeat(64);
test("heartbeat exposes only approved fields and preserves runtime progress",()=>{
 const state={enabled:true,session:"ready",lastTickAt:now-1000,latest:[{minutes:1,lastEnd:now-60000}],forwardObserver:{h1Bars:5,h4Bars:1,blocked:3,d1Bars:0},secret:"must not send",prices:[1234]};
 const p=goldHeartbeat(state,now);
 assert.equal(p.session,"ready");assert.equal(p.h1_bars,5);assert.equal(p.blocked,3);assert.equal(p.publishing,false);
 assert.equal(p.m1_close,new Date(now-60000).toISOString());assert.equal(p.h4_close,null);assert.equal(p.secret,undefined);assert.equal(p.prices,undefined);
});
test("maintenance failure still sends authenticated disconnected heartbeat",async()=>{
 let sent;const r=await runGoldScheduled({maintain:async()=>{throw Error("internal")},send:async(p,t)=>{sent={p,t};return {ok:true,status:200}},token,now:()=>now});
 assert.deepEqual(r,{maintenanceOk:false,heartbeatOk:true});assert.equal(sent.p.session,"disconnected");assert.equal(sent.p.last_tick_at,null);assert.equal(sent.t,token);
});
test("absent token never sends and emits safe diagnostic",async()=>{
 const logs=[];const r=await runGoldScheduled({maintain:async()=>({enabled:false}),send:async()=>assert.fail("unexpected send"),token:"bad",report:(...a)=>logs.push(a),now:()=>now});
 assert.deepEqual(r,{maintenanceOk:true,heartbeatOk:false});assert.equal(logs.at(-1)[1].status,"missing_or_invalid_secret");
});
test("failed network and HTTP rejection do not claim a successful heartbeat",async()=>{
 for(const send of [async()=>{throw Error("network")},async()=>({ok:false,status:401})]){
 const r=await runGoldScheduled({maintain:async()=>({enabled:true,session:"ready"}),send,token,now:()=>now});assert.equal(r.heartbeatOk,false);
 }
});
test("invalid runtime state is not reported as connected",()=>{
 assert.equal(goldHeartbeat({enabled:true,session:"unknown",forwardObserver:{h1Bars:-1}},now).session,"disconnected");
 assert.equal(goldHeartbeat({enabled:false,session:"ready"},now).session,"disabled");
});
