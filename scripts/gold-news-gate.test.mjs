import test from "node:test";import assert from "node:assert/strict";
import {goldCalendarWindow,normalizeGoldCalendar,goldNewsGate} from "../lib/trading/v2/gold-news-gate.mjs";
const now=Date.parse("2026-12-07T13:00:00Z"),MIN=60000,DAY=86400000,w=goldCalendarWindow(now);
const event=(at,patch={})=>({id:String(at),countryCode:"US",currency:"USD",importance:"high",name:"Consumer Price Index",time:new Date(at).toISOString(),timeMode:"exact",...patch});
const anchor=event(now+2*DAY),review={approved:true,reviewedAt:now-MIN,validUntil:now+DAY,required:[{at:now+2*DAY,namePattern:"Consumer Price Index"}]};
const snapshot=(rows=[anchor],checked=now)=>normalizeGoldCalendar(rows,w,checked);
test("only explicitly reviewed and fresh coverage can clear the gate",()=>{
 assert.equal(goldNewsGate(snapshot(),review,now).allowed,true);
 for(const r of [null,{...review,approved:false},{...review,validUntil:now-1},{...review,required:[]}])assert.equal(goldNewsGate(snapshot(),r,now).verified,false);
 assert.equal(goldNewsGate(snapshot([anchor],now-6*MIN),review,now).allowed,false);
});
test("30 minute blackout around exact release includes endpoints",()=>{
 for(const offset of [-30,0,30])assert.equal(goldNewsGate(snapshot([anchor,event(now+offset*MIN,{name:"Fed Rate Decision"})]),review,now).allowed,false);
});
test("tentative event blocks UTC dates conservatively",()=>{
 assert.equal(goldNewsGate(snapshot([anchor,event(now+DAY,{timeMode:"tentative"})]),review,now).allowed,false);
});
test("missing or shifted official anchor fails closed",()=>{
 assert.equal(goldNewsGate(snapshot([event(now+2*DAY+2*MIN)]),review,now).verified,false);
 assert.equal(goldNewsGate(snapshot([event(now+2*DAY,{name:"Other"})]),review,now).verified,false);
});
test("duplicate, empty, malformed, wrong impact or truncated response rejected",()=>{
 for(const rows of [[],[anchor,anchor],[{...anchor,time:"2026-12-08T12:30:00"}],[{...anchor,importance:"medium"}],[{...anchor,currency:"EUR"}],Array.from({length:500},(_,i)=>event(now+i*MIN))])assert.throws(()=>snapshot(rows));
});
test("official blackout and invalid interval are never silently ignored",()=>{
 assert.equal(goldNewsGate(snapshot(),{...review,blackouts:[{from:now-MIN,to:now+MIN}]},now).allowed,false);
 assert.equal(goldNewsGate(snapshot(),{...review,blackouts:[{from:now,to:now-1}]},now).verified,false);
});
