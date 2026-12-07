import {openingObservation,createGoldEntryTrace} from "../../market-data/gold-entry-trace.mjs";
import {goldTrialPosition,advanceGoldEntryMinute,advanceGoldTrial,invalidateGoldTrial} from "./gold-trial-lifecycle.mjs";
// A single global simulated exposure. Recovery must never pretend to have
// witnessed ticks during a restart. Persistence callbacks are synchronous.
export function createGoldTrialRuntime({entry,calendar,readOpen,save,enabled=false}){
 let position=readOpen(),trace=null;
 if(position?.status==="OPEN"){save(invalidateGoldTrial(position,"Collector restarted"));position=null;}
 const active=()=>position?.status==="OPEN";
 const armed=()=>typeof enabled==="function"?enabled()===true:enabled===true;
 function persist(p){save(p);position=p.status==="OPEN"?p:null;}
 function invalidate(reason){if(active())persist(invalidateGoldTrial(position,reason));trace=null;}
 function onTick(tick,receivedAt,bar){
  if(!active())return;
  if(trace){
   const partial=trace.ingest(tick,receivedAt);
   if(trace.status().fault){invalidate("Post-entry tick trace interrupted");return;}
   if(bar&&bar.start===position.at){
    if(!partial){invalidate("Entry minute boundary not verified");return;}
    persist(advanceGoldEntryMinute(position,partial,receivedAt,{postEntryOnly:true}));trace=null;
   }else if(partial){invalidate("Collector did not confirm entry minute");}
   return;
  }
  if(bar)persist(advanceGoldTrial(position,bar,receivedAt));
 }
 function candidate(c,bar,tick,receivedAt){
  const opening=openingObservation(tick,receivedAt,bar);
  const result={openingObserved:Boolean(opening),status:"BLOCKED",reason:"PUBLISHING_DISABLED"};
  if(!opening)return {...result,reason:"BOUNDARY_QUOTE_UNVERIFIED"};
  if(!armed())return result;
  const gate=calendar(receivedAt);
  const e=entry(c,opening,gate,active(),receivedAt);
  if(e.status!=="shadow")return {...result,reason:e.reason};
  const p=goldTrialPosition(c,e,receivedAt);
  const nextTrace=createGoldEntryTrace(opening,c.at);
  persist(p);trace=nextTrace;
  return {openingObserved:true,status:"OPEN",reason:"SIMULATED_ENTRY",id:p.id};
 }
 return {candidate,onTick,invalidate,status:()=>({active:active(),entryTrace:trace!==null,enabled:armed()})};
}
