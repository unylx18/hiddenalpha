import test from "node:test";import assert from "node:assert/strict";
import {classifyGoldQuote,classifyGoldCalendar,filterGoldRows,goldTrialStats,parseGoldTF} from "../lib/trading/v2/gold-feed.ts";
const now=Date.parse("2026-12-07T13:00:00Z");
const quote={symbol:"XAUUSD",timestamp:new Date(now-1000).toISOString(),bid:2000,ask:2000.4,stale:false};
test("provider health rejects wrong symbols, crossed quotes and future times",()=>{
 assert.equal(classifyGoldQuote(quote,now).quote,"fresh");
 for(const q of [{...quote,symbol:"XAUUSDT"},{...quote,ask:1999},{...quote,timestamp:new Date(now+3000).toISOString()},{...quote,bid:NaN},null])assert.equal(classifyGoldQuote(q,now).quote,"unavailable");
 assert.equal(classifyGoldQuote({...quote,stale:true},now).quote,"stale");
 assert.equal(classifyGoldQuote({...quote,timestamp:new Date(now-61000).toISOString()},now).quote,"stale");
});
test("calendar reachability is only reachability, malformed or empty data not verified",()=>{
 const e={id:"event",name:"Test fixture",countryCode:"US",currency:"USD",time:new Date(now).toISOString()};
 assert.deepEqual(classifyGoldCalendar([e]),{calendar:"reachable",calendarCount:1});
 for(const x of [[],null,[{...e,currency:"EUR"}],[{...e,time:"unknown"}]])assert.deepEqual(classifyGoldCalendar(x),{calendar:"unavailable",calendarCount:null});
});
test("timeframe filters and stats exclude indeterminate and unresolved results",()=>{
 const rows=[{strategy:"1m/h1_pullback_reclaim/ny_utc/extended",status:"TARGET",netR:2.98},{strategy:"5m/trend_two_bar_rejection/ny_utc/extended",status:"STOPPED",netR:-1.01},{strategy:"240m/wide_pullback",status:"INDETERMINATE",netR:null},{strategy:"60m/wide_pullback",status:"OPEN",netR:null}];
 assert.equal(parseGoldTF("unknown"),"All");assert.equal(parseGoldTF("H4"),"H4");
 assert.equal(filterGoldRows(rows,"M1","Closed").length,1);assert.equal(filterGoldRows(rows,"H4","Closed").length,0);assert.equal(filterGoldRows(rows,"All","Active").length,1);
 const s=goldTrialStats(rows);assert.equal(s.closed,2);assert.equal(s.winRate,50);assert.ok(Math.abs(s.netR-1.97)<1e-9);assert.equal(s.indeterminate,1);
 assert.equal(goldTrialStats([]).winRate,null);assert.equal(goldTrialStats([]).netR,null);
});
