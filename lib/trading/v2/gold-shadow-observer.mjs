// Warm-up and candidate telemetry only. No entries until source continuity,
// verified calendar and executable post-entry tick tracking are enabled.
export function createGoldObserver({adapter,readAfter,recordBlocked,onCandidate,maxBatch=240}){
 if(!Number.isSafeInteger(maxBatch)||maxBatch<1||maxBatch>1000)throw Error("Invalid replay limit");
 let cursor=-1,caughtUp=false,replayed=0,live=0,blocked=0,fault=null;
 function replay(asOf){
  if(fault||caughtUp)return;
  try{
   const rows=readAfter(cursor,maxBatch+1);
   if(!Array.isArray(rows)||rows.length>maxBatch+1)throw Error("Invalid replay response");
   for(const row of rows.slice(0,maxBatch)){
    if(row.start<=cursor)throw Error("Replay order");
    adapter.push(row,asOf);cursor=row.start;replayed++;
   }
   caughtUp=rows.length<=maxBatch;
  }catch{fault="warm-up replay failed";caughtUp=false;}
 }
 function observe(bar,now,tick){
  if(fault||!caughtUp)return;
  try{
   if(bar.start<=cursor)return;
   const candidates=adapter.push(bar,now);cursor=bar.start;live++;
   for(const c of candidates){
    if(c.at!==bar.end)continue;
    // Explicitly never publish a candidate or backfill a trade.
    const decision=onCandidate?.(c,bar,tick,now)??{status:"BLOCKED",reason:"CALENDAR_AND_ENTRY_TRACE_NOT_VERIFIED"};
    if(decision.status==="BLOCKED"){recordBlocked({id:c.strategy+":"+c.at,symbol:"XAUUSD",strategy:c.strategy,at:c.at,side:c.side,status:"BLOCKED",reason:decision.reason,openingObserved:decision.openingObserved===true});blocked++;}
   }
  }catch{fault="live observer failed";caughtUp=false;}
 }
 return {replay,observe,status:()=>({caughtUp,replayed,live,blocked,fault,...adapter.status()})};
}
