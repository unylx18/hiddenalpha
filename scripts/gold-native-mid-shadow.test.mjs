import test from "node:test";import assert from "node:assert/strict";
import {parseNativeGoldHistory,loadNativeGoldHistory,nativeGoldReadiness,nativeGoldShadowAt,NATIVE_MID_MODEL,nativePaperCandidates,nativePaperEntryCandidate,NATIVE_PAPER_MODEL} from "../lib/trading/v2/gold-native-mid-shadow.ts";
const MIN=60000,now=Date.parse("2026-12-07T12:00:00Z");
const raw=(frame,n=80)=>({symbol:"XAUUSD",interval:({60:"1h",240:"4h",1440:"1d"})[frame],bars:Array.from({length:n},(_,i)=>({openTime:new Date(Math.floor(now/(frame*MIN))*frame*MIN-(i+1)*frame*MIN).toISOString(),open:2000+i,high:2002+i,low:1999+i,close:2001+i,isOpen:false}))});
test("mid history sorted, active and closed; no fabricated bid or ask",()=>{
 const d=raw(60);d.bars.unshift({...d.bars[0],openTime:new Date(now).toISOString(),isOpen:true});d.bars[1]={...d.bars[1],high:2000,low:2000,close:2000};
 const rows=parseNativeGoldHistory(d,60,now);assert.equal(rows.length,79);assert.ok(rows[0].at<rows.at(-1).at);assert.equal(rows[0].bid,undefined);
});
test("reject malformed and mislabeled history",()=>{
 const good=raw(240);assert.throws(()=>parseNativeGoldHistory({...good,symbol:"EURUSD"},240,now));
 assert.throws(()=>parseNativeGoldHistory({...good,bars:[good.bars[0],good.bars[0]]},240,now));
 assert.throws(()=>parseNativeGoldHistory({...good,bars:[{...good.bars[0],openTime:new Date(now).toISOString()}]},240,now));
 assert.throws(()=>parseNativeGoldHistory({...good,bars:[{...good.bars[0],high:1}]},240,now));
});
test("load all three native timeframes and report only research readiness",async()=>{
 const h=await loadNativeGoldHistory(now,async url=>new Response(JSON.stringify(raw(url.includes("interval=1h")?60:url.includes("interval=4h")?240:1440))));
 const status=nativeGoldReadiness(h,now);assert.equal(status.model,NATIVE_MID_MODEL);assert.equal(status.h4ExpansionCountMet,true);assert.equal(status.pairedEquivalent,false);assert.equal(status.publishing,false);
 assert.equal(nativeGoldReadiness(h,now+16*MIN).fresh,false);
});
test("native shadow refuses noncausal or stale snapshots",()=>{
 const h={model:NATIVE_MID_MODEL,checkedAt:now+1,frames:{60:parseNativeGoldHistory(raw(60),60,now),240:parseNativeGoldHistory(raw(240),240,now),1440:parseNativeGoldHistory(raw(1440),1440,now)}};
 const bar={at:now,open:2000,high:2002,low:1999,close:2001};
 assert.deepEqual(nativeGoldShadowAt(h,bar,240,now),[]);
 assert.deepEqual(nativeGoldShadowAt({...h,checkedAt:now-16*MIN},bar,240,now),[]);
});

test("paper model uses only recent closed provider decisions and future actual minute",()=>{
 const bars=(frame)=>Array.from({length:100},(_,i)=>{const close=2000+i*2;return {at:now-(99-i)*frame*MIN,open:close-1,high:close+1,low:close-2,close};});
 const frames={60:bars(60),240:bars(240),1440:bars(1440).map((b,i)=>({...b,at:Math.floor(now/86400000)*86400000-(99-i)*86400000}))};
 frames[60][99].low=2150;
 const h={model:NATIVE_MID_MODEL,checkedAt:now+9000,frames};
 const candidates=nativePaperCandidates(h,now+10000);
 const one=candidates.find(x=>x.strategy==="60m/wide_pullback");
 assert.ok(one);assert.equal(one.model,NATIVE_PAPER_MODEL);assert.equal(one.decisionAt,now);
 assert.equal(nativePaperEntryCandidate(one,now),null);assert.equal(nativePaperEntryCandidate(one,now+4*MIN),null);
 const next=nativePaperEntryCandidate(one,now+MIN);assert.equal(next.at,now+MIN);assert.equal(next.decisionAt,now);
 assert.deepEqual(nativePaperCandidates(h,now+4*MIN),[]);assert.deepEqual(nativePaperCandidates(h,now),[]);
});
