import {fetchGoldCalendar,goldNewsGate} from "../lib/trading/v2/gold-news-gate.mjs";
// Official release anchors for the current December 2026 review. Do not turn
// this probe into an automatic coverage approval; it checks two scheduled events only.
const cpi=Date.parse("2026-12-10T13:30:00Z"),fedFrom=Date.parse("2026-12-08T00:00:00Z"),fedTo=Date.parse("2026-12-11T00:00:00Z");
const now=Date.now();
try{
 const s=await fetchGoldCalendar(now);
 const cpiMatch=s.events.some(e=>e.mode==="exact"&&Math.abs(e.at-cpi)<=60000&&(/consumer price index|\bcpi\b/i.test(e.name)));
 const fomcMatch=s.events.some(e=>e.at>=fedFrom&&e.at<fedTo&&(/fomc|fed.*(?:rate|interest)|federal funds rate/i.test(e.name)));
 const gate=goldNewsGate(s,null,now);
 console.log(JSON.stringify({schemaValid:true,eventCount:s.events.length,cpiOfficialAnchorMatched:cpiMatch,fomcMeetingWindowMatched:fomcMatch,unreviewedGateBlocked:!gate.allowed}));
 if(gate.allowed)process.exitCode=1;
 // Absence of an anchor is reported as a release blocker, not a transport failure.
}catch(e){console.log(JSON.stringify({schemaValid:false,reason:e instanceof Error?e.message:"Calendar probe failed"}));process.exitCode=1;}
