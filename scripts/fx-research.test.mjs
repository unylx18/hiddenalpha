import test from "node:test";
import assert from "node:assert/strict";
import { RESEARCH_INSTRUMENTS, parseCalendar, newsGate, parseCandles, researchSetup, officialScheduleSnapshot, BAR_MS } from "../lib/trading/v2/fx-research.ts";
const now=Date.parse("2026-12-04T13:30:00Z");
const fx=RESEARCH_INSTRUMENTS[1];
test("calendar converts UTC dates and blocks relevant high-impact events",()=>{
 const events=parseCalendar([{CalendarId:"1",Date:"2026-12-04T13:30:00",Country:"United States",Event:"Employment Situation",Importance:3,DateSpan:0}]);
 assert.equal(events[0].at,"2026-12-04T13:30:00.000Z");
 const cal={source:"test",status:"available",fetchedAt:new Date(now).toISOString(),events};
 assert.equal(newsGate(fx,cal,now).allowed,false);
 assert.equal(newsGate(fx,{...cal,events:[]},now).allowed,true);
 assert.equal(newsGate(fx,{...cal,status:"partial"},now).allowed,false);
 assert.equal(newsGate(fx,{...cal,fetchedAt:new Date(now-11*60_000).toISOString()},now).allowed,false);
});
test("tentative high-impact event blocks its UTC day",()=>{
 const events=parseCalendar([{CalendarId:"1",Date:"2026-12-04T00:00:00",Country:"United States",Event:"Tentative",Importance:3,DateSpan:1}]);
 assert.equal(newsGate(fx,{source:"test",status:"available",fetchedAt:new Date(now).toISOString(),events},now).allowed,false);
});
test("only completed valid bid/ask candles enter research",()=>{
 const c={complete:true,time:new Date(now-BAR_MS).toISOString(),mid:{o:"1",h:"1.2",l:".9",c:"1.1"},bid:{c:"1.099"},ask:{c:"1.101"}};
 assert.equal(parseCandles([c,{...c,complete:false},{...c,time:new Date(now).toISOString()}],now).length,1);
});
test("research setup fails closed on stale data and gaps",()=>{
 const rows=Array.from({length:51},(_,i)=>({at:now-(51-i)*BAR_MS,open:100,high:i===50?103:101,low:99,close:i===50?102:100,spread:.01}));
 assert.equal(researchSetup(rows,now).status,"candidate");
 assert.equal(researchSetup(rows,now+3600_000).status,"unavailable");
 assert.equal(researchSetup(rows.filter((_,i)=>i!==30),now).status,"unavailable");
 assert.equal(researchSetup(rows.map((c,i)=>i===50?{...c,spread:10}:c),now).status,"blocked");
});
test("spot gold is not a crypto perpetual",()=>assert.equal(RESEARCH_INSTRUMENTS[0].provider,"XAU_USD"));

test("official schedule fallback is partial and expires; never clears news gate",()=>{const cal=officialScheduleSnapshot(now);assert.equal(cal.status,"partial");assert.ok(cal.events.some(e=>e.id==="bls-cpi"));assert.equal(newsGate(fx,cal,now).allowed,false);assert.equal(officialScheduleSnapshot(Date.parse("2027-01-01T00:00:00Z")).events.length,0);});
