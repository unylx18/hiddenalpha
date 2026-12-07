import test from "node:test";
import assert from "node:assert/strict";
import {createGoldSignalRSession} from "../lib/market-data/gold-signalr-session.mjs";
const RS="\u001e", frame=x=>JSON.stringify(x)+RS;
const make=()=>{const sent=[],ticks=[],faults=[];
 const s=createGoldSignalRSession({send:x=>sent.push(JSON.parse(x.slice(0,-1))),onTick:(x,t)=>ticks.push([x,t]),onFault:x=>faults.push(x)});
 return {s,sent,ticks,faults};
};
test("exact JSON handshake, subscription and single-symbol receive",()=>{
 const {s,sent,ticks}=make();s.start(0);
 assert.deepEqual(sent,[{protocol:"json",version:1}]);
 s.receive(frame({}),1);
 assert.deepEqual(sent[1],{type:1,invocationId:"1",target:"Subscribe",arguments:[["XAUUSD"]]});
 s.receive(frame({type:1,target:"ReceiveTick",arguments:[{symbol:"XAUUSD"}]}),2);
 assert.equal(ticks.length,0);
 s.receive(frame({type:3,invocationId:"1"})+frame({type:1,target:"ReceiveTick",arguments:[{symbol:"XAUUSDT"}]}),3);
 s.receive(frame({type:1,target:"ReceiveTick",arguments:[{symbol:"XAUUSD",bid:4000,ask:4000.4}]}),4);
 assert.equal(s.status(),"ready");assert.equal(ticks.length,1);assert.equal(ticks[0][1],4);
});
test("fragmented and batched frames",()=>{
 const {s,ticks}=make();s.start(0);s.receive("{",1);s.receive("}"+RS+frame({type:3,invocationId:"1"}),2);
 const f=frame({type:1,target:"receivetick",arguments:[{symbol:"XAUUSD"}]});
 s.receive(f.slice(0,10),3);s.receive(f.slice(10)+f,4);assert.equal(ticks.length,2);
});
test("server timeouts and keepalive",()=>{
 const {s,sent,faults}=make();s.start(0);s.receive(frame({}),1);s.receive(frame({type:3,invocationId:"1"}),2);
 s.keepAlive(10000);assert.deepEqual(sent.at(-1),{type:6});
 s.keepAlive(36000);assert.equal(s.status(),"closed");assert.deepEqual(faults,["server timeout"]);
});
test("malformed input, rejection and server close fail closed",()=>{
 for(const bad of ["not-json"+RS,frame({error:"no"}),frame({type:7})]){
  const {s,faults}=make();s.start(0);s.receive(bad,1);assert.equal(s.status(),"closed");assert.equal(faults.length,1);
 }
 const {s,faults}=make();s.start(0);s.receive(frame({}),1);s.receive(frame({type:3,invocationId:"1",error:"denied"}),2);
 assert.equal(s.status(),"closed");assert.equal(faults.length,1);
});
