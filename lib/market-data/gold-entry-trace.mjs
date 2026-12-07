// Reconstruct only observations after the actual simulated opening quote.
// Never reuse a full minute candle to infer a post-entry exit.
const MIN=60000,MAX_GAP=10000;
function quote(tick,receivedAt){
 if(!tick||tick.symbol!=="XAUUSD"||tick.stale!==false||tick.marketState==="closed"||typeof tick.timestamp!=="string"||!/(?:Z|[+-]\d{2}:\d{2})$/i.test(tick.timestamp)||!Number.isSafeInteger(receivedAt))return null;
 const at=Date.parse(tick.timestamp),{bid,ask}=tick;
 if(!Number.isSafeInteger(at)||![bid,ask].every(n=>typeof n==="number"&&Number.isFinite(n)&&n>0)||ask<bid||receivedAt-at>5000||at-receivedAt>2000)return null;
 return {symbol:"XAUUSD",timestamp:at,receivedAt,bid,ask,stale:false};
}
export function openingObservation(tick,receivedAt,closedBar){
 const q=quote(tick,receivedAt);
 return q&&closedBar&&closedBar.end%MIN===0&&q.timestamp>=closedBar.end&&q.timestamp<=closedBar.end+5000&&receivedAt>=closedBar.end&&receivedAt<=closedBar.end+5000?q:null;
}
const ohlc=p=>({open:p,high:p,low:p,close:p});
function add(b,p){b.high=Math.max(b.high,p);b.low=Math.min(b.low,p);b.close=p;}
export function createGoldEntryTrace(opening,at){
 if(!opening||opening.symbol!=="XAUUSD"||opening.stale!==false||!Number.isSafeInteger(at)||at%MIN!==0||!Number.isSafeInteger(opening.timestamp)||!Number.isSafeInteger(opening.receivedAt)||opening.timestamp<at||opening.timestamp>at+5000||opening.receivedAt<at||opening.receivedAt>at+5000||opening.receivedAt<opening.timestamp-2000||opening.receivedAt-opening.timestamp>5000||![opening.bid,opening.ask].every(n=>Number.isFinite(n)&&n>0)||opening.ask<opening.bid)throw Error("Invalid opening observation");
 const bid=ohlc(opening.bid),ask=ohlc(opening.ask),mid=ohlc((opening.bid+opening.ask)/2);
 let last=opening,count=1,closed=false,fault=false;
 function ingest(tick,receivedAt){
  if(closed||fault)return null;
  const q=quote(tick,receivedAt);
  if(!q||q.timestamp<last.timestamp||q.receivedAt<last.receivedAt||q.timestamp-last.timestamp>MAX_GAP||q.receivedAt-last.receivedAt>MAX_GAP){fault=true;return null;}
  if(q.timestamp===last.timestamp&&q.bid===last.bid&&q.ask===last.ask)return null;
  if(q.timestamp>=at+MIN){
   closed=true;
   if(q.timestamp>=at+2*MIN||count<2||at+MIN-last.timestamp>MAX_GAP||receivedAt<at+MIN){fault=true;return null;}
   return {symbol:"XAUUSD",source:"biquote",quality:"observed-contiguous",start:at,end:at+MIN,tickCount:count,bid:{...bid},ask:{...ask},mid:{...mid}};
  }
  add(bid,q.bid);add(ask,q.ask);add(mid,(q.bid+q.ask)/2);last=q;count++;return null;
 }
 return {ingest,invalidate(){fault=true;},status:()=>({closed,fault,count,lastAt:last.timestamp})};
}
