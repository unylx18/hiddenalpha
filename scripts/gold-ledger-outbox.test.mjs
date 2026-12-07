import test from "node:test";import assert from "node:assert/strict";
import {createGoldLedgerOutbox,ledgerPayload} from "../lib/trading/v2/gold-ledger-outbox.mjs";
import {goldNewsGate} from "../lib/trading/v2/gold-news-gate.mjs";
import {GOLD_CALENDAR_REVIEW} from "../lib/trading/v2/gold-calendar-review.mjs";
const token="a".repeat(64);
const response=(status,outcome)=>new Response(JSON.stringify({ok:status===200,outcome}),{status});
const rig=(responses,secret=token)=>{const rows=[{seq:1,payload:"open"},{seq:2,payload:"closed"}],sent=[];const q=createGoldLedgerOutbox({token:secret,peek:()=>rows[0]??null,ack:seq=>{assert.equal(rows[0].seq,seq);rows.shift();},send:async(p,t)=>{assert.equal(t,token);sent.push(p);return responses.shift();}});return {q,rows,sent};};
test("outbox sends opening then terminal and deletes only valid acknowledgements",async()=>{
 const r=rig([response(200,"opened"),response(200,"closed")]);assert.equal(r.q.canAdmit(),false);
 await r.q.flush();assert.deepEqual(r.sent,["open","closed"]);assert.equal(r.rows.length,0);assert.equal(r.q.canAdmit(),true);
});
test("transient failure retries without deleting entries",async()=>{
 const r=rig([response(503),response(200,"duplicate"),response(200,"closed")]);
 await r.q.flush();assert.equal(r.rows.length,2);await r.q.flush();assert.equal(r.rows.length,0);assert.deepEqual(r.sent,["open","open","closed"]);
});
test("permanent rejection stops admission and preserves queue for diagnosis",async()=>{
 const r=rig([response(409,"stale_open")]);await r.q.flush();await r.q.flush();
 assert.equal(r.q.status().fault,"ledger_rejected_409");assert.equal(r.q.canAdmit(),false);assert.equal(r.rows.length,2);assert.equal(r.sent.length,1);
});
test("missing separate ledger token cannot deliver or admit",async()=>{
 const r=rig([],"");await r.q.flush();assert.equal(r.q.canAdmit(),false);assert.equal(r.sent.length,0);
});
test("only simulated model can generate ledger payload, null terminal fields explicit",()=>{
 assert.throws(()=>ledgerPayload({simulated:false}));const p=ledgerPayload({simulated:true,model:"gold-forward-conservative-v1",status:"OPEN"});assert.equal(p.netR,null);assert.equal(p.closedAt,null);
});
test("official partial review remains fail closed",()=>{
 const now=Date.parse("2026-12-07T14:00:00Z");const s={checkedAt:now,from:now-86400000,to:now+8*86400000,events:[{mode:"exact",at:Date.parse("2026-12-10T13:30:00Z"),name:"CPI"}]};
 assert.equal(goldNewsGate(s,GOLD_CALENDAR_REVIEW,now).allowed,false);
});
