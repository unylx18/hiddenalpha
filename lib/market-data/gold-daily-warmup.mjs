// Daily UTC warm-up from observed paired minutes only.
// V5 research accepts a day with >=1080 observed minutes and at least one
// active minute. This is a coverage threshold, not proof of full-session data.
import {validateGoldMinute} from "./gold-timeframe-aggregation.mjs";
const MIN=60000,DAY=1440*MIN;
export const GOLD_DAILY_MINUTES=1080;
export function createGoldDailyWarmup(){
 let day=null,last=-1,accepted=0,rejected=0;
 function finish(){
  if(!day)return null;
  const d=day;day=null;
  if(d.count<GOLD_DAILY_MINUTES||!d.active){rejected++;return null;}
  accepted++;
  return {at:d.end,open:d.open,high:d.high,low:d.low,close:d.close};
 }
 function push(bar,asOf){
  validateGoldMinute(bar);
  if(!Number.isSafeInteger(asOf)||bar.end>asOf||bar.start<=last)throw Error("Invalid daily warm-up chronology");
  const start=Math.floor(bar.start/DAY)*DAY,active=bar.bid.high!==bar.bid.low||bar.ask.high!==bar.ask.low;
  const midpoint=k=>(bar.bid[k]+bar.ask[k])/2;
  const closed=[];
  if(day&&day.start!==start){const prev=finish();if(prev)closed.push(prev);}
  if(!day)day={start,end:start+DAY,open:midpoint("open"),high:midpoint("high"),low:midpoint("low"),close:midpoint("close"),count:1,active};
  else{day.high=Math.max(day.high,midpoint("high"));day.low=Math.min(day.low,midpoint("low"));day.close=midpoint("close");day.count++;day.active||=active;}
  last=bar.start;
  if(bar.end===day.end){const completed=finish();if(completed)closed.push(completed);}
  return closed;
 }
 return {push,status:()=>({currentDay:day?.start??null,observedMinutes:day?.count??0,accepted,rejected})};
}
